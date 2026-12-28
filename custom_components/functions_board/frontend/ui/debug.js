import { btn, clock, clockShort, DBG_BACK, DBG_FILTERS, DBG_ICON, DBG_MAX, DBG_QUIET, esc, helpBtn, HIST_LATEST, histOlder, HIST_SPANS, inLogbook, OUTCOME, runPath, runsEnded, stopAsk, stopAt, stopCond, stopOf, stopsUnsaid, T, tabs, tlDebugChain, tlFromDebug, tlStep, toList, trigVar, VER_DOMAINS, whyStopped } from '../lib/index.js';

export const debugPart = {
    /* ======================================================================================================
       part: debug: History (0.37.0; the debugger and the Runs list before it): what ran and what changed in the open
       function, newest first, from Home Assistant's logbook and traces. It follows along live while it's open (with a
       Pause), opens with the latest and goes further back when asked, and its Runs tab also lists the stored runs from before that. It can be
       narrowed to one piece (a box's Runs). A row picked lights what led to it, and the step bar goes back along that
       chain; Why? follows a row further back than this (ui/cause.js). Owns _dbg, _dbgSel, _dbgFlt, _dbgSeq (PARTS):
       only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._dbg = null; this._dbgSeq = 0; },
        // the debugger and a run followed on the board
        actions: {
          'dbg-pause': () => { this._dbgPause(); },
          'dbg-all': () => { this._dbgAll(); },
          'dbg-why': () => this._dbgWhy(),
          'dbg-mon': () => { this._monitorDlg(); },
          'dbg-clear': () => { if (this._dbg) { this._dbg.entries = []; this._dbg.byId = new Map(); this._dbg.cleared = Date.now(); this._dbg.chain = null; this._dbgSel = null; this._renderDbg(); } },
          'dbg-flt': (el) => { this._dbgFlt = el.dataset.v; this._renderDbg(); const tl = this._$.drawer.querySelector('.dtl'); if (tl) tl.scrollTop = 0; },
          'dbg-older': () => { this._dbgOlder(); },
          'dbg-pick': (el) => { this._dbgPick(el.dataset.id); },
          'why-run': (el) => { this._showRun({ kind: 'run', key: el.dataset.key, t: Date.now(), run: { domain: 'automation', item_id: el.dataset.item, run_id: el.dataset.rid } }, null); },
          'lit-clear': () => { this._clearLit(); this._dbgSel = null; if (this._dbg) this._dbg.chain = null; this._renderDbg(); },
          'lit-replay': () => { if (this._litSteps) this._lightSteps(this._litSteps, this._litRun); },
          'flow-go': (el) => { this._flowGo(+el.dataset.i, true); },
          'flow-play': () => { this._flowPlay(); },
          'flow-undo': () => { if (this._flow && this._flow.act && this._sbx) this._sbxRewind(this._flow.act.step0); },
          'flow-ghost': (el) => { const f = this._flow, i = f ? f.steps.findIndex((x) => x.box === el.dataset.g || x.links.some((l) => l.a === el.dataset.g || l.b === el.dataset.g)) : -1; if (i >= 0) this._flowGo(i, true); },
          'lit-trace': () => { this._openLitTrace(); },
        },
        leave: { debug: () => this._dbgStop() },
        // (keep: as it was left)
        places: { history: { mode: 'debug', open: (at) => this._openDebug(at.keep ? { keep: true } : { key: at.key, tab: at.tab }), find: (id) => [...this._$.drawer.querySelectorAll('.dtl .dbrow')].find((x) => x.dataset.id === id) || null } },
      };
    },
    // the stored runs of the function's automations and scripts (the boxes' "its last run failed" marks read them)
    async _loadRuns() {
      const m = this._model;
      if (!m) return;
      const map = new Map();
      m.nodes.forEach((n, k) => {
        if (n.kind === 'outside' || (n.domain !== 'automation' && n.domain !== 'script')) return;
        const id = this._itemId(n);
        if (id) map.set(n.domain + ':' + id, k);
      });
      let runs = [];
      if (map.size) {
        const lists = await Promise.all(['automation', 'script'].map((dom) => this._ws({ type: 'trace/list', domain: dom }, { fallback: [] })
          .then((l) => (l || []).map((r) => Object.assign({}, r, { domain: dom })))));
        runs = lists.flat().filter((r) => map.has(r.domain + ':' + r.item_id)).map((r) => Object.assign(r, { key: map.get(r.domain + ':' + r.item_id) }));
        const t = (r) => Date.parse((r.timestamp && r.timestamp.start) || '') || 0;
        runs.sort((a, b) => t(b) - t(a));
      }
      if (m !== this._model) return;
      this._runs = runs;
      const latest = new Map();
      runs.forEach((r) => { if (!latest.has(r.key)) latest.set(r.key, r); });
      this._errKeys = new Set([...latest.values()].filter((r) => r.error || r.script_execution === 'error').map((r) => r.key));
      this._refreshStates();
    },
    // ---- the function debugger (9.4): a timeline of what happens to the function while the panel is open, with
    // what caused each step. Picking a step lights the chain that led to it on the board, one step at a time.
    // only: the piece it is narrowed to; chain: the ids that led to the row first picked, oldest first; paused: by the person
    // from: everything since then was read; want: until there are this many; reach: Map(piece → from), a piece's own
    // read further back than the function's
    _dbgNew(label) { const now = Date.now(), back = DBG_BACK * 60000; return { from: now - back, want: HIST_LATEST, max: DBG_MAX, reach: new Map(), stops: null, filling: false, until: null, label, rec: false, entries: [], byId: new Map(), subs: [], poll: null, since: Date.now(), users: new Map(), seen: null, ents: new Set(), logbook: null, back, only: null, chain: null, paused: false }; },
    // o.key: narrowed to one piece (a box's Runs); o.tab: the tab to show; o.keep: as it was left (back from a trace)
    async _openDebug(o = {}) {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      this._capture = null;
      const narrow = (g) => {
        if (o.keep) return;
        // (0.38.0rc25) the whole function after one box: every kind again, not the tab that fitted the box
        if (g.only && !o.key) this._dbgFlt = 'all';
        g.only = o.key && this._model.nodes.has(o.key) ? o.key : null;
        // narrowed to one box it is that box's History tab
        if (g.only) this._inspAt(g.only, 'history');
        if (o.tab && DBG_FILTERS[o.tab]) this._dbgFlt = o.tab;
      };
      // open already on this function: only what it shows changes (it isn't left and opened again)
      if (this._dw.is('debug') && this._dbg && this._dbg.label === label && this._$.drawer.querySelector('.dtl')) { narrow(this._dbg); this._renderDbg(); this._renderWhy(); this._ha.quiet(this._dbgFill(), 'what is there stays', null); return; }
      this._dw.open('debug');
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${T('hist_title', { fnName: esc(this._fnName(label)) })}</span><span class="rec" role="status"><ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon><span class="rect"></span></span><span class="dpause"></span>${btn({ kind: 'icon', act: 'dbg-mon', icon: 'mdi:monitor-eye', label: T('add_a_monitor_box_the') })}${btn({ kind: 'icon', act: 'dbg-clear', icon: 'mdi:broom', label: T('clear_the_timeline') })}${helpBtn('debugging#history', T('lens_history'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="ibarh"></div><div class="itabsh"></div><div class="dbg"><div class="donly" hidden></div><div class="dflt"></div><div class="dwhy" hidden></div><div class="dstep" hidden></div><div class="dtl"><div class="muted pad">${T('dbg_reading')}</div></div></div>`);
      this._fitLitbar();
      if (!this._dbg || this._dbg.label !== label) this._dbg = this._dbgNew(label);
      const g = this._dbg;
      narrow(g);
      // opened, it follows live: a pause is for while it's open
      g.paused = false;
      await this._dbgStart();
      this._renderDbg();
      this._renderWhy();
      this._ha.quiet(this._dbgFill(), 'what is there stays', null);
    },
    // Pause: nothing new is added until it follows again (what happened meanwhile is read then, as far back as it reaches)
    _dbgPause() {
      const g = this._dbg;
      if (!g) return;
      if (g.rec) { g.paused = true; this._dbgStop(false, T('hist_paused_note')); this._renderDbg(); }
      else { g.paused = false; this._dbgStart().then(() => this._renderDbg()); }
    },
    // all of the function again, after one piece's
    _dbgAll() { const g = this._dbg; if (g && g.only) { g.only = null; this._renderDbg(); } },
    // the function's entities, and the entities behind its devices and its area, floor and label targets
    _dbgEntities() {
      const m = this._model, out = new Set();
      if (!m) return [];
      m.nodes.forEach((n, k) => {
        if (n.kind === 'tool') return;
        if (!k.includes(':') && this._hass.states[k]) out.add(k);
        (n.targets || []).forEach((x) => out.add(x));
        if (k.startsWith('device:')) this._ents.forEach((e) => { if (e.device_id === k.slice(7) && this._hass.states[e.entity_id]) out.add(e.entity_id); });
      });
      return [...out];
    },
    async _dbgStart() {
      const g = this._dbg;
      if (!g || g.rec) return;
      g.rec = true;
      // (following again after a pause, what happened since is read; opened, all of its reach)
      const c = this._haConn, back = new Date(g.until ? g.until - 60000 : g.from).toISOString(), ents = this._dbgEntities();
      g.until = null;
      g.ents = new Set(ents);
      if (g.entries.length) this._dbgAdd({ kind: 'note', t: Date.now(), text: T('recording_again') });
      // this session's own tests (events have no entity, so the logbook below doesn't list them)
      this._testsSince(g.from).forEach((x) => this._dbgAdd(Object.assign({ id: 'test:' + x.t + ':' + x.key }, x)));
      // (0.39.0) what was changed about the function, and what its checks said; and how long its automations' runs usually take
      this._ha.quiet(this._dbgLog(), 'without it, History is what ran and what changed', null);
      this._earlyPrime();
      // what happened to its entities, and what caused it: the logbook, the last 15 minutes first, then live
      if (ents.length) {
        const p = c.subscribeMessage((msg) => this._dbgLogbook(msg), { type: 'logbook/event_stream', start_time: back, entity_ids: ents.slice(0, 500) });
        g.subs.push(p);
        try { await p; g.logbook = true; } catch (e) {
          g.logbook = false;
          this._dbgAdd({ kind: 'note', t: Date.now(), text: T('the_logbook_isn_t_available') });
        }
      }
      if (!g.rec) return;
      // action calls: Home Assistant's action history for the last 15 minutes, then live
      this._ws({ type: 'logbook/get_action_calls', start_time: back }).then((rows) => { (rows || []).forEach((r) => this._dbgCall(r)); this._renderDbgSoon(); }, () => {});
      g.subs.push(c.subscribeEvents((ev) => this._dbgCallEvent(ev), 'call_service'));
      // states the logbook leaves out (counters, measurements), or all of them without a logbook
      g.seen = new Map(ents.map((k) => { const s = this._hass.states[k]; return [k, s ? s.last_changed : null]; }));
      // every run, also the ones a condition stopped, from the traces; and those of them the traces no longer have
      await this._dbgTraces();
      if (!g.stops) this._ha.quiet(this._dbgStops(), 'without them, only the stops the traces still have are listed', null);
      if (g.rec) this._clock.every('dbg-poll', 4000, () => this._dbgTraces()); else this._clock.cancel('dbg-poll');
      if (!g.users.size) this._ws({ type: 'config/auth/list' }).then((us) => { (us || []).forEach((u) => g.users.set(u.id, u.name)); this._renderDbgSoon(); }, () => {});
    },
    // the open debugger follows the open function (another function: start again; new members: listen for them too)
    _dbgFollow(label) {
      if (!this._dw.state || this._dw.state.mode !== 'debug') return;
      const g = this._dbg;
      if (!g || g.label !== label) { this._dbgStop(true); this._dbg = null; this._openDebug(); }
      else if (g.rec) {
        // new members: listen for them too
        const ents = this._dbgEntities();
        if (ents.length !== g.ents.size || ents.some((k) => !g.ents.has(k))) { this._dbgStop(true); g.until = null; g.stops = null; g.from = Date.now() - g.back; g.reach.clear(); this._dbgStart().then(() => this._dbgFill()); }
      }
    },
    // back on the page: an open debugger records again
    _dbgResume() { if (this._dw.state && this._dw.state.mode === 'debug' && this._dbg && !this._dbg.rec && !this._dbg.paused) this._dbgStart(); },
    // a note from elsewhere (a test step, a trigger that would fire) while the debugger records this function
    _dbgNote(entry, anyFn) { const g = this._dbg; if (g && g.rec && (anyFn || g.label === (this._model && this._model.label))) this._dbgAdd(entry); },
    _dbgStop(quiet, why) {
      const g = this._dbg;
      if (!g || !g.rec) return;
      g.rec = false;
      g.until = Date.now();
      this._clock.cancel('dbg-poll');
      g.subs.forEach((p) => this._ha.drop(p));
      g.subs = [];
      if (!quiet) this._dbgAdd({ kind: 'note', t: Date.now(), text: why || T('stopped_recording') });
    },
    _dbgAdd(e) {
      const g = this._dbg;
      if (!g) return null;
      // Clear starts the list again: what happened before it stays out, also when the traces are read again
      if (g.cleared && e.t && e.t < g.cleared) return null;
      if (!e.id) e.id = e.kind + ':' + (++this._dbgSeq);
      if (g.byId.has(e.id)) return g.byId.get(e.id);
      // (0.37.1b5) the list full, one older than all it holds isn't added: it went out to make room, and was read
      // again every 4 seconds, put in and pushed out again (with the list drawn each time)
      if (g.entries.length >= g.max && e.t != null && g.entries.length && e.t <= g.entries[0].t) return null;
      g.byId.set(e.id, e);
      // in time order: most arrive last, the 15 minutes read at the start can come in between
      let i = g.entries.length;
      while (i > 0 && g.entries[i - 1].t > e.t) i--;
      g.entries.splice(i, 0, e);
      if (g.entries.length > g.max) g.byId.delete(g.entries.shift().id);
      // a run can arrive after the calls and changes it made: they now know their cause
      if (e.kind === 'run' && e.ctx) this._dbgOwn(e);
      this._renderDbgSoon();
      return e;
    },
    _dbgOwn(run) {
      const g = this._dbg, by = { kind: run.run.domain === 'script' ? 'script' : 'auto', key: run.key, text: this._nameOf(run.key) };
      g.entries.forEach((x) => { if (x !== run && x.ctx === run.ctx && x.kind !== 'run' && (!x.by || (x.by.kind !== 'auto' && x.by.kind !== 'script'))) x.by = by; });
    },
    _userName(id) {
      if (!id) return T('a_user');
      if (this._hass.user && id === this._hass.user.id) return T('you');
      return (this._dbg && this._dbg.users.get(id)) || T('a_user');
    },
    // what caused a logbook entry or an action call, from the context Home Assistant attached to it
    _dbgCause(ev) {
      const et = ev.context_event_type;
      if ((et === 'automation_triggered' || et === 'script_started') && ev.context_entity_id) {
        return { kind: et === 'script_started' ? 'script' : 'auto', key: ev.context_entity_id, text: ev.context_name || this._nameOf(ev.context_entity_id) };
      }
      if (et === 'automation_triggered' || et === 'script_started') return { kind: 'pending', text: ev.context_name || T('an_automation_or_script') };
      if (et === 'call_service') return { kind: 'user', text: (ev.context_user_id ? this._userName(ev.context_user_id) : T('an_action')) + (ev.context_domain ? ` (${ev.context_domain}.${ev.context_service})` : '') };
      if (ev.context_user_id) return { kind: 'user', text: this._userName(ev.context_user_id) };
      if (et) return { kind: 'event', text: et };
      return this._dbgSelf(ev.entity_id);
    },
    // nobody and nothing is named with it: its device, or what Home Assistant runs itself (a timer that ran out, an automation loaded
    // again after an edit), which has none
    _dbgSelf(key) {
      const d = String(key || '').split('.')[0];
      return { kind: 'self', text: VER_DOMAINS.has(d) || d === 'sun' ? T('ha_itself') : T('its_device_or_integration') };
    },
    _dbgLogbook(msg) {
      const g = this._dbg;
      if (!g || !msg || !Array.isArray(msg.events)) return;
      msg.events.forEach((ev) => {
        const t = Math.round((+ev.when || 0) * 1000), k = ev.entity_id;
        if (ev.domain === 'functions_board' || ev.name === 'Functions Board') {
          // a test: this session's are listed already; ones from another board come from the logbook
          if (!this._testsSince(t - 5000).some((x) => Math.abs(x.t - t) < 5000)) this._dbgAdd({ id: 'lbt:' + t, kind: 'test', t, key: k || null, text: T('test', { message: String(ev.message || '').replace(/^test: /, '') }), by: { kind: 'user', text: T('another_board') } });
          return;
        }
        if (ev.run_id && (ev.domain === 'automation' || ev.domain === 'script')) {
          const id = 'run:' + ev.run_id, was = g.byId.get(id), by = this._dbgCause(ev);
          if (was) { was.ctx = was.ctx || ev.context_id; if (!was.src) was.src = ev.source || ''; if (by.kind === 'auto' || by.kind === 'script') was.by = by; return; }
          this._dbgAdd({ id, kind: 'run', t, key: k, run: { domain: ev.domain, item_id: ev.item_id, run_id: ev.run_id }, src: ev.source || '', ctx: ev.context_id, by, state: 'running' });
          return;
        }
        if (k && ev.state != null) {
          if (k.startsWith('script.')) return;  // on and off are its runs, listed already
          this._dbgAdd({ id: 'st:' + k + ':' + t, kind: 'state', t, key: k, state: ev.state, by: this._dbgCause(ev) });
          return;
        }
        if (ev.message) this._dbgAdd({ id: 'lb:' + t + ':' + (k || '') + ':' + ev.message, kind: 'log', t, key: k || null, text: `${ev.name || (k ? this._nameOf(k) : '')} ${ev.message}`.trim(), by: this._dbgCause(ev) });
      });
      this._renderDbgSoon();
    },
    // an action call that touches the function: one of its entities, devices or areas, one of its scripts or
    // action boxes, or a call made by one of its automations or scripts
    _dbgCall(r, live) {
      const g = this._dbg, m = this._model;
      if (!g || !m || !r || !r.domain || DBG_QUIET.has(r.domain)) return;
      const sd = r.service_data || {}, ents = toList(sd.entity_id).filter((x) => typeof x === 'string');
      const by = r.context_entity_id && m.nodes.get(r.context_entity_id);
      const svcKey = 'svc:' + r.domain + '.' + r.service, scKey = r.domain === 'script' ? 'script.' + r.service : null;
      const mine = (by && by.kind === 'member') || ents.some((x) => g.ents.has(x)) || toList(sd.device_id).some((x) => m.nodes.has('device:' + x))
        || toList(sd.area_id).some((x) => m.nodes.has('area:' + x)) || toList(sd.floor_id).some((x) => m.nodes.has('floor:' + x))
        || toList(sd.label_id).some((x) => m.nodes.has('label:' + x)) || (scKey && m.nodes.has(scKey)) || m.nodes.has(svcKey);
      if (!mine) return;
      const t = Math.round((+r.when || 0) * 1000);
      let id = 'call:' + (r.context_id || '') + ':' + r.domain + '.' + r.service + ':' + ents.join(',') + ':' + Math.round(t / 1000);
      if (live && g.byId.has(id) && g.byId.get(id)._live) {
        let n = 2;
        while (g.byId.has(id + '#' + n)) n++;
        id = id + '#' + n;
      }
      this._dbgAdd({ id, kind: 'call', t, _live: !!live,
        key: ents.find((x) => m.nodes.has(x)) || (scKey && m.nodes.has(scKey) ? scKey : m.nodes.has(svcKey) ? svcKey : null),
        svc: r.domain + '.' + r.service, ents, ctx: r.context_id, by: this._dbgCause(r) });
    },
    _dbgCallEvent(ev) {
      const d = (ev && ev.data) || {}, cx = (ev && ev.context) || {}, run = this._dbgRunByCtx(cx.id);
      // the same shape as a row of the action history
      const r = { domain: d.domain, service: d.service, service_data: Object.assign({}, d.service_data || {}), context_id: cx.id, when: (Date.parse(ev.time_fired) || Date.now()) / 1000, context_user_id: cx.user_id };
      if (run) Object.assign(r, { context_event_type: run.run.domain === 'script' ? 'script_started' : 'automation_triggered', context_entity_id: run.key, context_name: this._nameOf(run.key) });
      // made from within a run the logbook hasn't listed yet: its run fills in the name when it arrives (_dbgOwn)
      else if (cx.parent_id && !cx.user_id) Object.assign(r, { context_event_type: 'automation_triggered', context_name: T('an_automation_or_script') });
      this._dbgCall(r, true);
    },
    _dbgRunByCtx(id) {
      const g = this._dbg;
      if (!id || !g) return null;
      for (let i = g.entries.length - 1; i >= 0; i--) { const e = g.entries[i]; if (e.kind === 'run' && e.ctx === id) return e; }
      return null;
    },
    // (0.39.0) the runs that took far longer than that automation's own do: said again when either is read
    _dbgSlow() {
      let any = false;
      ((this._dbg && this._dbg.entries) || []).forEach((e) => {
        if (e.kind !== 'run' || e.secs == null || !e.run || e.run.domain !== 'automation') return;
        const slow = this._earlySlow(e.key, e.t, e.secs);
        if (!!slow !== !!e.slow) { e.slow = slow; any = true; }
      });
      if (any) this._renderDbgSoon();
    },
    // runs from the traces: those a condition stopped, and why; the logbook only lists the ones that went ahead
    async _dbgTraces() {
      const g = this._dbg, m = this._model;
      if (!g || !g.rec || !m || g.tracing || m.label !== g.label) return;
      const ids = new Map();
      m.nodes.forEach((n, k) => { if (n.kind === 'member' && (n.domain === 'automation' || n.domain === 'script')) { const id = this._itemId(n); if (id) ids.set(n.domain + ':' + id, k); } });
      if (!ids.size) return;
      g.tracing = true;
      try {
        const doms = ['automation', 'script'].filter((d) => [...ids.keys()].some((x) => x.startsWith(d + ':')));
        const lists = await Promise.all(doms.map((dom) => this._ws({ type: 'trace/list', domain: dom }).then((l) => (l || []).map((r) => Object.assign({}, r, { domain: dom })), () => null)));
        // (0.37.2) History moved on to another function (or stopped) while they were read: they aren't its runs
        if (this._dbg !== g || !g.rec) return;
        const from = g.from, listed = new Set();
        lists.filter(Boolean).flat().forEach((r) => {
          const key = ids.get(r.domain + ':' + r.item_id), t = Date.parse((r.timestamp && r.timestamp.start) || '') || 0;
          if (!key) return;
          listed.add(r.run_id);
          // (0.37.0) a stored run from before the reach is kept as an earlier run: the Runs tab and one piece's list show it
          const id = 'run:' + r.run_id, e = g.byId.get(id), upd = { state: r.state, exec: r.script_execution, err: r.error || null, nt: !!r.not_triggered, old: t < from, secs: r.state === 'stopped' && r.timestamp && r.timestamp.finish ? (Date.parse(r.timestamp.finish) - t) / 1000 : null };
          if (e) {
            if (e.state !== upd.state || e.exec !== upd.exec) { Object.assign(e, upd); if (!e.src && r.trigger) e.src = r.trigger; this._dbgExplain(e); this._renderDbgSoon(); }
            return;
          }
          this._dbgExplain(this._dbgAdd(Object.assign({ id, kind: 'run', t, key, run: { domain: r.domain, item_id: r.item_id, run_id: r.run_id }, src: r.trigger || '' }, upd)));
        });
        // (0.39.0b7) the logbook goes back further than the traces: a run they no longer have isn't still running. How it
        // ended is what the integration kept of it, where it did
        const kept = this._earlyRuns(), read = new Set(doms.filter((x, i) => lists[i])), ends = new Map();
        // (each kept run is one of the list's, whether or not that one's trace is there: runsEnded)
        const endOf = (e) => { if (!ends.has(e.key)) ends.set(e.key, runsEnded(g.entries.filter((x) => x.kind === 'run' && x.key === e.key), kept && kept.get(e.key))); return ends.get(e.key).get(e); };
        g.entries.forEach((e) => {
          if (e.kind !== 'run' || !e.run || !e.run.run_id || !read.has(e.run.domain) || listed.has(e.run.run_id) || e.t > Date.now() - 10000) return;
          if (!(e.state === 'running' && !e.exec) && !(e.exec === 'gone' && kept)) return;
          const was = e.exec, r = endOf(e);
          Object.assign(e, { state: 'stopped', exec: r.exec, secs: r.secs, gone: true });
          if (e.exec !== was) this._renderDbgSoon();
        });
        this._dbgSlow();
      } finally { g.tracing = false; }
    },
    // (0.39.0b7) the latest events, so that it never opens empty on a function that has been quiet: with too few in the time
    // picked, what came before is read too, backwards, a longer stretch at a time, until there are enough of what is shown (the
    // function, or the one piece it is narrowed to: read for that piece alone, as far back as that takes)
    _dbgFrom() { const g = this._dbg; return g.only && g.reach.has(g.only) ? Math.min(g.reach.get(g.only), g.from) : g.from; },
    _dbgHave() { const g = this._dbg, from = this._dbgFrom(); return g.entries.filter((e) => e.kind !== 'note' && e.t >= from && this._dbgShown(e, 'all')).length; },
    _dbgEntsOf(key) {
      const n = this._model && this._model.nodes.get(key), out = new Set((n && n.targets) || []);
      if (this._hass.states[key]) out.add(key);
      if (key.startsWith('device:')) this._ents.forEach((e) => { if (e.device_id === key.slice(7) && this._hass.states[e.entity_id]) out.add(e.entity_id); });
      return [...out];
    },
    async _dbgFill() {
      const g = this._dbg;
      if (!g || !g.rec || g.filling) return;
      g.filling = true;
      this._renderDbgSoon();
      const key = g.only;
      try {
        for (let to = this._dbgFrom(), from; this._dbg === g && g.only === key && this._dbgHave() < g.want && (from = histOlder(Date.now(), to)) != null; to = this._dbgFrom()) {
          const ents = key ? this._dbgEntsOf(key) : [...g.ents], span = { start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString() };
          const rows = ents.length ? await this._ws(Object.assign({ type: 'logbook/get_events', entity_ids: ents.slice(0, 500) }, span), { fallback: null }) : [];
          if (this._dbg !== g) return;
          if (!rows) break;
          // (the actions called, for the last day: they are kept for the whole home, not by function)
          const day = Date.now() - 864e5;
          const calls = !key && to > day ? await this._ws({ type: 'logbook/get_action_calls', start_time: new Date(Math.max(from, day)).toISOString(), end_time: span.end_time }, { optional: 'without them the changes they made still show', fallback: null }) : null;
          if (this._dbg !== g) return;
          if (key) g.reach.set(key, from); else g.from = from;
          this._dbgLogbook({ events: rows });
          (calls || []).forEach((r) => this._dbgCall(r));
          this._testsSince(from).forEach((x) => this._dbgAdd(Object.assign({ id: 'test:' + x.t + ':' + x.key }, x)));
          this._dbgStopsIn();
          // more than the list holds: it reaches only as far as the oldest it kept
          if (!key && g.entries.length >= g.max) g.from = g.entries[0].t;
          g.entries.forEach((e) => { if (e.kind !== 'note') e.old = e.t < g.from; });
        }
        await this._dbgTraces();
      } finally { g.filling = false; }
      this._renderDbg();
      // (narrowed to another piece meanwhile: its own)
      if (this._dbg === g && g.only !== key) await this._dbgFill();
    },
    _dbgOlder() {
      const g = this._dbg;
      if (!g || g.filling) return;
      g.want = this._dbgHave() + HIST_LATEST;
      g.max += DBG_MAX;
      this._ha.quiet(this._dbgFill(), 'what is there stays', null);
    },
    // the times a condition stopped one of its automations, from before the traces: Home Assistant logs nothing for those,
    // and the integration keeps when each was and at which condition (days.py)
    async _dbgStops() {
      const g = this._dbg, m = this._model, ids = m ? [...m.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key) : [];
      if (!ids.length || this._storeMode !== 'shared') return;
      const r = await this._ws({ type: 'functions_board/activity', ids }, { optional: 'an integration from before 0.39.0 keeps none', fallback: null });
      if (this._dbg !== g || !r || !r.stops) return;
      g.stops = [];
      Object.entries(r.stops).forEach(([key, list]) => stopsUnsaid(list, g.entries.filter((e) => e.kind === 'run' && e.key === key), (r.edited || {})[key]).forEach((x) => g.stops.push(Object.assign({ key }, x))));
      this._dbgStopsIn();
    },
    _dbgStopsIn() {
      const g = this._dbg, from = this._dbgFrom();
      (g.stops || []).forEach((x) => {
        if (x.t < from || (from < g.from && x.t < g.from && x.key !== g.only)) return;
        const n = this._model && this._model.nodes.get(x.key), at = n && n.config && x.step ? stopAt(n.config, x.step) : null, cond = at ? stopCond(at, ...this._condWords()) : '';
        this._dbgAdd({ id: `stop:${x.key}:${x.t}`, kind: 'run', t: x.t, key: x.key, run: { domain: 'automation' }, src: '', state: 'stopped', exec: 'failed_conditions', why: cond ? T('hist_stopped_at', { cond }) : '', gone: true, secs: null, old: x.t < g.from, stop: stopAsk(at) });
      });
    },
    // the foot of the list: how far back it goes, and the way further
    _dbgEndHtml() {
      const g = this._dbg;
      if (g.filling) return `<p class="dbend muted" role="status">${T('hist_filling')}</p>`;
      return histOlder(Date.now(), this._dbgFrom()) == null ? `<p class="dbend muted">${T('hist_end', { days: HIST_SPANS[HIST_SPANS.length - 1] / 24 })}</p>`
        : `<p class="dbend">${btn({ kind: 'text', act: 'dbg-older', icon: 'mdi:chevron-down', text: T('hist_older') })}</p>`;
    },
    async _dbgExplain(e) {
      if (!e || e.why || e.explaining || e.state !== 'stopped' || !(e.nt || e.exec === 'failed_conditions' || e.exec === 'error' || e.err)) return;
      e.explaining = true;
      const tr = await this._ws({ type: 'trace/get', domain: e.run.domain, item_id: e.run.item_id, run_id: e.run.run_id }, { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null });
      e.explaining = false;
      if (!tr) return;
      e.why = whyStopped(tr, ...this._condWords());
      e.stop = tr.script_execution === 'failed_conditions' || e.exec === 'failed_conditions' ? stopAsk(stopOf(tr)) : null;
      if (!e.ctx && tr.context) e.ctx = tr.context.id;
      this._renderDbgSoon();
    },
    // the board sees every state; the logbook leaves counters and measurements out
    _dbgStates() {
      const g = this._dbg;
      if (!g || !g.rec || !g.seen) return;
      g.seen.forEach((was, k) => {
        const s = this._hass.states[k];
        if (!s || s.last_changed === was) return;
        g.seen.set(k, s.last_changed);
        const d = k.split('.')[0];
        if (g.logbook && inLogbook(k, s.attributes)) return;
        if (d === 'script') return;
        const cx = s.context || {}, run = this._dbgRunByCtx(cx.id), t = Date.parse(s.last_changed) || Date.now();
        const by = run ? { kind: run.run.domain === 'script' ? 'script' : 'auto', key: run.key, text: this._nameOf(run.key) }
          : this._sim.get(k) === cx.id ? { kind: 'user', text: T('a_test_simulated') } : cx.user_id ? { kind: 'user', text: this._userName(cx.user_id) } : this._dbgSelf(k);
        this._dbgAdd({ id: 'st:' + k + ':' + t, kind: 'state', t, key: k, state: s.state, by });
      });
    },
    _renderDbgSoon() { this._clock.once('dbg', 200, () => this._renderDbg()); },
    // what the list shows of an entry: its piece's when narrowed to one, and an earlier stored run only among the runs
    _dbgShown(e, tab) {
      const g = this._dbg, only = g.only;
      if (only && e.kind !== 'note' && e.key !== only && !(e.ents || []).includes(only) && !(e.by && e.by.key === only)) return false;
      return !e.old || !!e.row || tab === 'run' || !!only;
    },
    _renderDbg() {
      const g = this._dbg, d = this._$.drawer;
      if (!g || !this._dw.state || this._dw.state.mode !== 'debug') return;
      const box = d.querySelector('.dtl'), fl = d.querySelector('.dflt'), rec = d.querySelector('.rec'), on = d.querySelector('.donly'), ps = d.querySelector('.dpause');
      if (!box) return;
      if (rec) { rec.classList.toggle('on', !!g.rec); rec.querySelector('.rect').textContent = g.rec ? T('hist_live') : T('hist_paused'); }
      if (ps) this._put(ps, g.rec ? btn({ kind: 'icon', act: 'dbg-pause', icon: 'mdi:pause', label: T('hist_pause') }) : btn({ kind: 'icon', act: 'dbg-pause', icon: 'mdi:play', label: T('hist_follow') }));
      // narrowed to one box, it is that box's: its name is the title, as on its other tabs
      const ttl = d.querySelector('.dhead .dtitle'), tt = g.only ? this._boxName(g.only) : T('hist_title', { fnName: this._fnName(g.label) });
      if (ttl && ttl.textContent !== tt) ttl.textContent = tt;
      const it = d.querySelector('.itabsh');
      if (it) this._put(it, g.only ? this._inspBarHtml(g.only, 'history') : '');
      if (on) { on.hidden = !g.only; this._put(on, g.only ? `<span>${esc(T('hist_only', { name: this._boxName(g.only) }))}</span>${btn({ kind: 'text', act: 'dbg-all', text: T('hist_all') })}` : ''); }
      const F = DBG_FILTERS, cur = F[this._dbgFlt] ? this._dbgFlt : 'all';
      const count = (tab, kinds) => g.entries.filter((e) => e.kind !== 'note' && (!kinds || kinds.includes(e.kind)) && this._dbgShown(e, tab)).length;
      if (fl) this._put(fl, tabs({ act: 'dbg-flt', value: cur, label: T('dbg_show_a'), items: Object.entries(F).map(([k, [t, kinds]]) => [k, t, count(k, kinds)]) }));
      // newest first
      const kinds = F[cur][1], list = g.entries.filter((e) => (!kinds || kinds.includes(e.kind) || e.kind === 'note') && this._dbgShown(e, cur)).reverse();
      const top = box.scrollTop, h0 = box.scrollHeight;
      this._put(box, list.length ? list.map((e) => this._dbgRow(e) + (e.row && e.id === this._dbgSel ? this._flDetail(e, g.entries) : '')).join('') + (cur === 'edit' ? this._flKeepHtml() : this._dbgEndHtml())
        : `${cur === 'edit' ? this._flKeepHtml() : ''}<div class="muted pad">${cur === 'edit' ? T('fl_none') : g.filling ? '' : g.only ? T('hist_none_one') : T('hist_none')}</div>${this._dbgEndHtml()}`);
      // new rows come in at the top: a list scrolled down stays on what it was showing
      if (top > 40) box.scrollTop = top + (box.scrollHeight - h0);
      this._dbgStepBar();
      this._lensDraw();
      this._inspWidth();
      this._inspBarRefresh();
    },
    // the one box History is narrowed to (its History tab), or null
    _dbgOnly() { return (this._dbg && this._dw.is('debug') && this._dbg.only) || null; },
    // the step bar of the row picked: back along what led to it (the chain of the row first picked), and Why? for
    // what goes further back than History does
    _dbgStepBar() {
      const g = this._dbg, bar = this._$.drawer.querySelector('.dstep');
      if (!g || !bar) return;
      const e = this._dbgSel && g.byId.get(this._dbgSel), chain = e && g.chain && g.chain.includes(e.id) ? g.chain : null;
      bar.hidden = !chain;
      if (!chain) { this._put(bar, ''); return; }
      const ask = this._dbgAsk(e);
      // (0.37.2, N33) a step found only a moment after what it led to is said as probably that
      const main = this._dbgWords(e).main, guess = (g.guess || []).includes(e.id);
      // (0.39.0b10) the list follows what happens now; the moment looked at has a label of its own
      const html = `<span class="dsat">${T('hist_moment', { t: `<b>${esc(clock(new Date(e.t).toISOString()))}</b>` })}</span>` + this._tlBarHtml('dbg', tlStep(chain, e.id), guess ? T('hist_probably', { what: main }) : main)
        + (!ask ? '' : btn({ kind: 'text', act: 'dbg-why', icon: 'mdi:help-circle-outline', text: ask.key === e.key ? T('hist_why') : ask.state == null ? T('hist_why_ent', { name: this._boxName(ask.key) }) : T('hist_why_was', { name: this._boxName(ask.key), state: this._stLow(ask.key, ask.state) }) }));
      this._put(bar, html);
    },
    // what Why? is asked about for a row: the change or the run itself; for a run a condition stopped, what that condition went
    // by, as it was then. (0.39.0b8) Home Assistant's logbook has no entry for a run that didn't get past its conditions, so
    // asked about the run itself it said there was none, under the row that said there was. null: nothing to ask, or nothing the
    // logbook could say (0.39.0b9: a measurement, an attribute). at: when the condition was looked at (else when the run began)
    _dbgAsk(e) {
      const here = (k) => !!k && !!this._hass.states[k] && !!this._model && this._model.nodes.has(k);
      if (e.kind === 'run' && (e.nt || e.exec === 'failed_conditions')) return e.stop && here(e.stop.ent) && inLogbook(e.stop.ent, this._hass.states[e.stop.ent].attributes) ? { key: e.stop.ent, state: e.stop.state, so: true, at: e.stop.at || e.t } : null;
      return (e.kind === 'state' || e.kind === 'run') && here(e.key) ? { key: e.key } : null;
    },
    // a step of the bar: the chain in time order, so back is to what led to the row picked
    _dbgStep(dir) {
      const g = this._dbg;
      if (!g || !g.chain) return;
      const at = tlStep(g.chain, this._dbgSel, dir), e = at.id != null && g.byId.get(at.id);
      if (!e || e.id === this._dbgSel) return;
      this._dbgSel = e.id;
      this._renderDbg();
      const row = this._$.drawer.querySelector('.dtl .dbrow.on');
      if (row) row.scrollIntoView({ block: 'nearest' });
      const steps = g.chain.slice(0, at.n).map((id) => g.byId.get(id)).filter(Boolean);
      // that moment on the board at once (no replay): what led to the step, and a run's own path
      if (e.kind === 'run') this._showRun(e, steps, { atOnce: true }); else this._lightSteps(steps, null, { atOnce: true });
    },
    // Why? for the row picked: followed back as far as the logbook goes, across functions
    _dbgWhy() {
      const g = this._dbg, e = g && this._dbgSel && g.byId.get(this._dbgSel);
      const ask = e && this._dbgAsk(e);
      if (!ask) return null;
      const from = { word: e.kind === 'run' ? T('go_back_run') : T('go_back_hist'), at: { fn: g.label, panel: 'history', keep: true, item: e.id } };
      return this._go({ fn: g.label, key: ask.key, panel: 'why', of: { at: ask.at || e.t, so: ask.so, state: ask.state, q: ask.so ? { t: e.t, main: this._dbgWords(e).main, sub: e.why || '' } : null } }, from);
    },
    // an entry in words
    _dbgWords(e) {
      const nm = (k) => (k ? this._boxName(k) : '');
      let main = '', sub = '';
      if (e.kind === 'state') { main = `${nm(e.key)} → ${this._fmtState(e.key, e.state)}`; sub = e.by ? T('by', { text: e.by.text }) : ''; }
      else if (e.kind === 'run') {
        const o = e.nt ? { text: T('didn_t_fire_2'), cls: 'muted' } : !e.exec && e.state === 'running' ? { text: T('running'), cls: 'blue' } : e.exec === 'gone' ? { text: T('hist_ran'), cls: '' } : OUTCOME({ state: e.state, script_execution: e.exec, error: e.err });
        main = `${nm(e.key)} · ${o.text.charAt(0).toLowerCase() + o.text.slice(1)}`;
        sub = [e.by && (e.by.kind === 'auto' || e.by.kind === 'script') && e.by.key !== e.key ? T('started_by', { text: e.by.text }) : e.src ? T('triggered_by_2', { src: e.src }) : '', e.why, e.slow ? T('hist_slow', { d: this._cmpFor(e.secs * 1000), usual: this._cmpFor(e.slow.usual * 1000) }) : ''].filter(Boolean).join(' · ');
      } else if (e.row) return this._flWords(e);
      else if (e.kind === 'call') { main = e.svc + (e.ents && e.ents.length ? ' → ' + e.ents.map(nm).join(', ') : ''); sub = e.by ? T('by', { text: e.by.text }) : ''; }
      else { main = e.text || ''; sub = e.by ? T('by', { text: e.by.text }) : e.kind === 'test' ? T('from_this_board') : ''; }
      return { main, sub };
    },
    _dbgRow(e) {
      if (e.kind === 'note') return `<div class="dbrow note" data-tid="${esc(e.id)}"><span class="rt">${esc(clockShort(e.t))}</span><span class="dm">${esc(e.text)}</span></div>`;
      // (0.37.0) a row of the timeline (ui/timeline.js), its tone from the model; the debugger's own kind stays on it
      // beside the timeline's (a logbook line is a change, a watch a test). A day that isn't today is said.
      const row = tlFromDebug(e), w = this._dbgWords(e);
      return this._tlRowHtml(row, { cls: [row.kind === e.kind ? '' : 'k-' + e.kind, e.old ? 'old' : ''].filter(Boolean).join(' '), on: this._dbgSel === e.id, attrs: ` data-act="dbg-pick" data-id="${esc(e.id)}" data-key="${esc(e.key || '')}"`,
        time: clock(new Date(e.t).toISOString()), icon: (e.row ? this._flIcon(e) : DBG_ICON[e.kind]) || 'mdi:circle-small', main: w.main, sub: w.sub });
    },
    // (0.39.0) the list of changes read again: something was added to it, or how long it is kept changed
    _dbgReload() {
      const g = this._dbg;
      if (!g || !this._dw.is('debug')) return;
      g.entries = g.entries.filter((e) => { const mine = e.kind === 'edit' || e.kind === 'check'; if (mine) g.byId.delete(e.id); return !mine; });
      this._ha.quiet(this._dbgLog(), 'what is there stays', null);
    },
    async _dbgLog() {
      const g = this._dbg, list = await this._flEntries(g.label, g.from);
      if (this._dbg !== g) return;
      list.forEach((e) => this._dbgAdd(e));
      this._renderDbg();
    },
    async _dbgPick(id) {
      const g = this._dbg, e = g && g.byId.get(id);
      if (!e) return;
      // (0.39.0) a change or a check result: what it was opens under it (picked again, it closes)
      if (e.row) { this._dbgSel = this._dbgSel === id ? null : id; g.chain = null; this._clearLit(); this._renderDbg(); return; }
      this._dbgSel = id;
      const steps = this._dbgChain(e);
      g.chain = steps.map((x) => x.id);
      g.guess = steps.guess || [];
      this._renderDbg();
      if (e.kind === 'run') await this._showRun(e, steps);
      else this._lightSteps(steps);
    },
    // what led to a step, as far back as the timeline goes: a change was made by a run, a run was set off by a change
    // what led to a row, oldest first (0.37.0: the rule is the timeline's, lib/timeline.js)
    _dbgChain(e0) { return tlDebugChain(this._dbg ? this._dbg.entries : [], e0); },
    // a run on the board (4.5): its trigger arrow and the arrows to what it actually called, with its trace a click away
    async _showRun(e, steps, o) {
      const r = e.run;
      let tr = null;
      // (0.39.0b7) one whose trace Home Assistant no longer has: what led to it, and the box itself
      if (!e.gone) try { tr = await this._ws({ type: 'trace/get', domain: r.domain, item_id: r.item_id, run_id: r.run_id }); }
      catch (err) { this._toast(T('could_not_read_its_trace', { err: (err && (err.message || err.code)) || err })); }
      if (!this._model) return;
      const path = tr ? runPath(e.key, tr, this._model.edges) : { keys: [e.key], edges: [] };
      let chain = steps || [e];
      // an event trigger carries what fired it (a timer, say): follow the chain from that change
      const tv = tr && trigVar(tr), from = tv && ((tv.event && tv.event.data && tv.event.data.entity_id) || tv.entity_id);
      if (this._dbg && chain.length === 1 && typeof from === 'string') {
        // (0.37.2, N33) the newest at or before the run; one a moment after only when there is none
        const was = this._dbg.entries.slice().reverse().filter((x) => x.kind === 'state' && x.key === from && x.t <= e.t + 150 && e.t - x.t < 60000);
        const before = was.find((x) => x.t <= e.t) || was[was.length - 1];
        if (before) chain = this._dbgChain(before).concat([e]);
      }
      this._lightSteps(chain, { keys: path.keys, edges: path.edges, e, tr }, o);
    },

};
