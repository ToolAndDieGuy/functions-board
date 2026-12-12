import { DBG_BACK, DBG_FILTERS, DBG_ICON, DBG_QUIET, OUTCOME, T, btn, buildTimeline, clock, clockShort, esc, runPath, seg, srcKey, tabs, tag, timelineChain, toList, traceWhy, trigVar, whyStopped } from '../lib/index.js';

export const debugPart = {
    /* ======================================================================================================
       part: debug: the debugger, runs, whole-function timeline and "Why did this change?" Owns _dbg,
       _dbgSel, _dbgFlt, _dbgScrolled, _dbgSeq, _wft (PARTS): only its own methods use them; the other parts
       ask its methods.
       ====================================================================================================== */
    async _openRuns(opt = {}) {
      const hasFn = !!(this._model && this._data && this._data.ui.current);
      const tab = opt.tab || (hasFn ? 'runs' : 'why');
      if (!hasFn && tab !== 'why') return;
      if (!this._leaveDrawerMode()) return;
      this._capture = null;
      this._drawer = { mode: 'runs' };
      const prev = this._wft;
      const seq = ((prev && prev.seq) || 0) + 1;
      this._wft = {
        seq,
        tab,
        hours: opt.hours || (prev && prev.hours) || 6,
        tl: null,
        whyEnt: opt.entityId != null ? opt.entityId : (prev && prev.whyEnt) || '',
        why: null,
        sel: null,
        users: (prev && prev.users) || new Map(),
        loading: false,
      };
      const d = this._$.drawer;
      d.hidden = false;
      const title = hasFn
        ? T('runs_3', { fnName: esc(this._fnName(this._data.ui.current)) })
        : T('wft_why_title');
      const tabBar = hasFn
        ? `<div class="wfttabs">${tabs({ act: 'wft-tab', value: tab, label: T('wft_tabs_a'), items: [['runs', T('runs')], ['timeline', T('wft_tab_tl')], ['why', T('wft_tab_why')]] })}</div>`
        : '';
      this._put(d, `<div class="dhead"><span class="dtitle">${title}</span>${btn({ kind: 'icon', act: 'refresh', icon: 'mdi:refresh', label: T('refresh') })}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>${tabBar}<div class="runs"><div class="muted pad">${T('loading')}</div></div>`);
      this._fitLitbar();
      const session = this._wft;
      await this._wftLoadActive();
      return this._wft === session && this._drawer?.mode === 'runs' && session.tab === tab;
    },
    _wftRefresh() {
      const w = this._wft;
      if (!w || !this._drawer || this._drawer.mode !== 'runs') { this._openRuns(); return; }
      this._openRuns({ tab: w.tab, hours: w.hours, entityId: w.whyEnt });
    },
    async _wftTab(tab) {
      const w = this._wft;
      if (!w || !this._drawer || this._drawer.mode !== 'runs') return;
      if (w.tab === tab) return;
      ++w.seq;
      w.loading = false;
      w.tab = tab;
      w.sel = null;
      const tb = this._$.drawer.querySelector('.wfttabs');
      if (tb) this._put(tb, tabs({ act: 'wft-tab', value: tab, label: T('wft_tabs_a'), items: [['runs', T('runs')], ['timeline', T('wft_tab_tl')], ['why', T('wft_tab_why')]] }));
      await this._wftLoadActive();
    },
    async _wftWin(hours) {
      const w = this._wft;
      if (!w || !hours) return;
      w.hours = hours;
      w.tl = null;
      w.why = null;
      await this._wftLoadActive();
    },
    async _wftLoadActive() {
      const w = this._wft;
      if (!w || !this._drawer || this._drawer.mode !== 'runs') return;
      if (w.tab === 'runs') {
        await this._loadRuns();
        if (this._wft === w && w.tab === 'runs') this._renderRuns();
        return;
      }
      if (w.tab === 'timeline') {
        await this._wftLoadTimeline();
        return;
      }
      if (w.tab === 'why') {
        if (w.whyEnt) await this._wftLoadWhy(w.whyEnt);
        else this._wftRenderWhy();
      }
    },
    async _wftUsers() {
      const w = this._wft;
      if (!w) return new Map();
      if (!w.users.size) {
        const us = await this._ws({ type: 'config/auth/list' }, { optional: 'user names may be unavailable on restricted profiles', fallback: [] });
        (us || []).forEach((u) => w.users.set(u.id, u.name));
      }
      return w.users;
    },
    _wftUserName(id) {
      if (!id) return T('a_user');
      if (this._hass && this._hass.user && id === this._hass.user.id) return T('you');
      return (this._wft && this._wft.users.get(id)) || (this._dbg && this._dbg.users.get(id)) || T('a_user');
    },
    async _wftAllTraces(scopeMap) {
      const lists = await Promise.all(['automation', 'script'].map((dom) => this._ws({ type: 'trace/list', domain: dom }, { optional: 'traces may be unavailable if trace integration is off', fallback: null })
        .then((l) => l?.map((r) => Object.assign({}, r, { domain: dom })))));
      const map = scopeMap || this._wftHomeLogicMap();
      const rows = lists.flat().filter(Boolean)
        .filter((r) => map.has(r.domain + ':' + r.item_id))
        .map((r) => Object.assign({}, r, { key: map.get(r.domain + ':' + r.item_id) }));
      return { rows, partial: lists.some((l) => !l) };
    },
    _wftHomeLogicMap() {
      const map = new Map();
      (this._ents || []).forEach((e) => {
        if (!/^(automation|script)\./.test(e.entity_id)) return;
        const dom = e.entity_id.split('.')[0];
        const id = e.unique_id || (dom === 'script' ? e.entity_id.slice(7) : null);
        if (id) map.set(dom + ':' + id, e.entity_id);
      });
      Object.entries((this._hass && this._hass.states) || {}).forEach(([k, st]) => {
        if (k.startsWith('automation.') && st && st.attributes && st.attributes.id) {
          map.set('automation:' + st.attributes.id, k);
        } else if (k.startsWith('script.')) {
          map.set('script:' + k.slice(7), k);
        }
      });
      return map;
    },
    async _wftLoadTimeline() {
      const w = this._wft, m = this._model;
      if (!w || !m) return;
      const seq = ++w.seq;
      w.loading = true;
      this._wftRenderTimeline();
      const now = Date.now();
      const sinceMs = now - w.hours * 3600000;
      const start = new Date(sinceMs).toISOString();
      const end = new Date(now).toISOString();
      const ents = this._dbgEntities();
      const fnMap = new Map();
      m.nodes.forEach((n, k) => {
        if (n.kind === 'outside' || (n.domain !== 'automation' && n.domain !== 'script')) return;
        const id = this._itemId(n);
        if (id) fnMap.set(n.domain + ':' + id, k);
      });
      const [events, traceResult] = await Promise.all([
        ents.length
          ? this._ws({ type: 'logbook/get_events', start_time: start, end_time: end, entity_ids: ents.slice(0, 500) }, { optional: 'logbook history may be disabled or unavailable', fallback: null })
          : Promise.resolve([]),
        fnMap.size ? this._wftAllTraces(fnMap) : Promise.resolve({ rows: [] }),
        this._wftUsers(),
      ]);
      if (this._wft !== w || w.seq !== seq || !this._drawer || this._drawer.mode !== 'runs') return;
      w.loading = false;
      const traces = traceResult.rows;
      w.notice = this._wftNotice(events, traceResult);
      w.truncated = ents.length > 500;
      w.tl = buildTimeline(events || [], traces || [], {
        nameOf: (k) => this._boxName(k),
        userName: (id) => this._wftUserName(id),
        sinceMs,
      });
      this._wftRenderTimeline();
    },
    _wftNotice(events, traces) {
      const notes = [];
      if (!events) notes.push(T('wft_unavailable'));
      if (traces.partial) notes.push(T('wft_trace_missing'));
      return notes.length ? '<div class="muted pad" role="status">' + esc(notes.join(' ')) + '</div>' : '';
    },
    _wftWinBar(hours) {
      return `<div class="wftbar">${seg({ act: 'wft-win', value: String(hours), label: T('wft_win_a'), options: [['1', T('wft_1h')], ['6', T('wft_6h')], ['24', T('wft_24h')]] })}</div>`;
    },
    _wftRenderTimeline() {
      const w = this._wft, box = this._$.drawer.querySelector('.runs');
      if (!w || !box || w.tab !== 'timeline') return;
      const head = this._wftWinBar(w.hours) + (w.loading ? '' : w.notice || '')
        + (!w.loading && w.truncated ? `<div class="muted pad">${T('wft_partial_home')}</div>` : '')
        + (!w.loading && w.tl?.length > 150 ? `<div class="muted pad">${T('wft_partial', { n: 150, total: w.tl.length })}</div>` : '');
      if (w.loading) { this._put(box, `${head}<div class="muted pad">${T('loading')}</div>`); return; }
      const list = (w.tl || []).slice(0, 150);
      if (!list.length) { this._put(box, `${head}<div class="muted pad">${T('wft_tl_empty')}</div>`); return; }
      const rows = list.map((e) => {
        const icon = e.kind === 'run' ? 'mdi:play-circle-outline' : e.kind === 'state' ? 'mdi:swap-horizontal' : 'mdi:text-box-outline';
        const main = e.kind === 'state'
          ? `${e.name} → ${this._fmtState(e.key, e.state)}`
          : e.kind === 'run'
            ? `${e.name}${e.outcome ? ' · ' + e.outcome.text.toLowerCase() : ''}`
            : e.text;
        const subParts = [];
        if (e.kind === 'run' && e.src) subParts.push(T('triggered_by_2', { src: e.src }));
        else if (e.cause && e.cause.text) subParts.push(T('by', { text: e.cause.text }));
        const badge = e.hasTrace ? tag(T('wft_trace_tag'), 'blue') : tag(e.kind === 'state' && e.cause.kind === 'external' ? T('wft_unknown') : T('wft_log_only_tag'));
        const cls = (e.outcome && e.outcome.cls) || '';
        return `<button class="dbrow k-${esc(e.kind)} ${cls}${w.sel === e.id ? ' on' : ''}" data-act="wft-pick" data-id="${esc(e.id)}" data-key="${esc(e.key || '')}">`
          + `<span class="rt">${esc(clock(new Date(e.t).toISOString()))}</span><ha-icon icon="${icon}"></ha-icon>`
          + `<span class="dm"><b>${esc(main)}</b>${subParts.length ? `<span>${esc(subParts.join(' · '))}</span>` : ''}</span>${badge}</button>`;
      }).join('');
      this._put(box, `${head}<div class="muted pad small">${T('wft_tl_note')}</div>${rows}`);
    },
    async _wftPick(id) {
      const w = this._wft;
      if (!w || !w.tl) return;
      const e = w.tl.find((x) => x.id === id);
      if (!e) return;
      w.sel = id;
      this._wftRenderTimeline();
      const chain = timelineChain(e, w.tl);
      const runEntry = chain.slice().reverse().find((x) => x.traceRef) || (e.traceRef ? e : null);
      const steps = chain.map((x) => (x.kind === 'state'
        ? { kind: 'state', key: x.key, state: x.state, t: x.t }
        : x.kind === 'run'
          ? { kind: 'run', key: x.key, t: x.t, run: x.traceRef || null }
          : { kind: 'log', key: x.key, text: x.text, t: x.t }));
      if (runEntry && runEntry.traceRef) {
        await this._showRun({ kind: 'run', key: runEntry.traceRef.key || runEntry.key, t: runEntry.t, run: runEntry.traceRef }, steps);
      } else {
        this._lightSteps(steps);
      }
    },
    async _wftLoadWhy(entityId) {
      const w = this._wft;
      if (!w) return;
      const eid = String(entityId || '').trim();
      w.whyEnt = eid;
      const seq = ++w.seq;
      if (!eid) { w.loading = false; w.why = null; this._wftRenderWhy(); return; }
      w.loading = true;
      this._wftRenderWhy();
      const now = Date.now();
      const sinceMs = now - w.hours * 3600000;
      const start = new Date(sinceMs).toISOString();
      const end = new Date(now).toISOString();
      const [events, traceResult] = await Promise.all([
        this._ws({ type: 'logbook/get_events', start_time: start, end_time: end, entity_ids: [eid] }, { optional: 'logbook history may be disabled or unavailable', fallback: null }),
        this._wftAllTraces(null),
        this._wftUsers(),
      ]);
      if (this._wft !== w || w.seq !== seq || !this._drawer || this._drawer.mode !== 'runs') return;
      w.loading = false;
      const traces = traceResult.rows;
      w.notice = this._wftNotice(events, traceResult);
      w.why = traceWhy(eid, events || [], traces || [], {
        nameOf: (k) => this._nameOf(k),
        userName: (id) => this._wftUserName(id),
        sinceMs,
      });
      this._wftRenderWhy();
    },
    _wftFnFor(keys) {
      const fns = (this._data && this._data.functions) || [];
      const cur = this._data && this._data.ui.current;
      const hasAny = (lid) => keys.some((k) => {
        if (!k) return false;
        const reg = this._entMap.get(k);
        if (reg && (reg.labels || []).includes(lid)) return true;
        return lid === cur && this._model && this._model.nodes.has(k);
      });
      if (cur && hasAny(cur)) return cur;
      return fns.find((lid) => hasAny(lid)) || null;
    },
    _wftRenderWhy() {
      const w = this._wft, box = this._$.drawer.querySelector('.runs');
      if (!w || !box || w.tab !== 'why') return;
      const fnEnts = this._model
        ? [...this._model.nodes.keys()].filter((k) => !k.includes(':') && !/^(automation|script)\./.test(k)).slice(0, 8)
        : [];
      const allEnts = Object.keys((this._hass && this._hass.states) || {}).filter((k) => !/^(automation|script)\./.test(k)).sort().slice(0, 400);
      const chips = fnEnts.length
        ? `<div class="wftchips">${fnEnts.map((k) => `<button class="chip${w.whyEnt === k ? ' on' : ''}" data-act="wft-why-ent" data-k="${esc(k)}">${esc(this._boxName(k))}</button>`).join('')}</div>`
        : '';
      const picker = (w.loading ? '' : w.notice || '') + `<div class="wftpick"><div class="wftrow"><input type="text" name="wft_ent" list="wft-ents" value="${esc(w.whyEnt)}" placeholder="${esc(T('wft_pick_ph'))}" aria-label="${esc(T('wft_pick_a'))}">${btn({ kind: 'secondary', act: 'wft-why-go', text: T('wft_why_go') })}</div>${chips}${this._wftWinBar(w.hours)}<datalist id="wft-ents">${allEnts.map((k) => `<option value="${esc(k)}">${esc(this._nameOf(k))}</option>`).join('')}</datalist></div>`;
      if (w.loading) { this._put(box, `${picker}<div class="muted pad">${T('loading')}</div>`); return; }
      if (!w.whyEnt) { this._put(box, `${picker}<div class="muted pad">${T('wft_why_hint')}</div>`); return; }
      const res = w.why;
      if (!res || !res.changes.length) {
        this._put(box, `${picker}<div class="muted pad">${T('wft_why_none', { name: esc(this._nameOf(w.whyEnt)) })}</div>`);
        return;
      }
      const rows = res.changes.map((c, i) => {
        const fnLid = this._wftFnFor([c.runKey, res.entityId]);
        const fnName = fnLid ? this._fnName(fnLid) : '';
        const traceNote = (c.hasTrace ? tag(T('wft_trace_tag'), 'blue')
          : tag(c.evidence === 'unknown' ? T('wft_unknown') : T('wft_log_only_tag')))
          + (c.parentLink ? tag(T('wft_parent')) : '');
        const showBtn = fnLid
          ? btn({ kind: 'text', act: 'wft-why-show', icon: 'mdi:map-marker-path', text: fnLid === (this._data && this._data.ui.current) ? T('wft_light_here') : T('wft_open_fn', { fnName }), data: { i: String(i), lid: fnLid } })
          : '';
        return `<div class="wftcard"><div class="wftctop"><span class="wftsum">${esc(c.summary)}</span>${traceNote}</div>`
          + (c.runKey && !c.hasTrace ? `<div class="muted small">${T('wft_no_trace_note')}</div>` : '')
          + (showBtn ? `<div class="wftcacts">${showBtn}</div>` : '')
          + `</div>`;
      }).join('');
      const limit = res.total > res.changes.length ? T('wft_partial', { n: res.changes.length, total: res.total }) : '';
      this._put(box, `${picker}${esc(limit)}<div class="wftlist">${rows}</div>`);
    },
    async _wftWhyShow(idx, fnLid) {
      const w = this._wft;
      const c = w && w.why && w.why.changes[idx];
      if (!c) return;
      if (fnLid && fnLid !== (this._data && this._data.ui.current)) {
        await this._open(fnLid);
      }
      if (this._wft !== w || this._drawer?.mode !== 'runs' || w.why?.changes[idx] !== c || !this._model) return;
      const steps = c.steps.map((x) => (x.kind === 'run'
        ? { kind: 'run', key: x.key, t: x.t, run: x.traceRef || null }
        : { kind: 'state', key: x.key, state: x.state || '', t: x.t }));
      if (c.traceRef && c.runKey) {
        await this._showRun({ kind: 'run', key: c.runKey, t: c.t, run: c.traceRef }, steps);
      } else {
        this._lightSteps(steps);
      }
    },
    _wftInput(el) {
      if (!el || el.name !== 'wft_ent' || !this._wft) return false;
      this._wft.whyEnt = el.value;
      return true;
    },
    _wftChange(el) {
      if (!el || el.name !== 'wft_ent' || !this._wft) return false;
      const v = el.value.trim();
      this._wft.whyEnt = v;
      if (v && this._hass && this._hass.states[v]) this._wftLoadWhy(v);
      return true;
    },
    _wftWhyGo() {
      const inp = this._$.drawer.querySelector('input[name="wft_ent"]');
      const v = (inp ? inp.value : (this._wft && this._wft.whyEnt) || '').trim();
      if (v) this._wftLoadWhy(v);
    },
    // From Tune panel's "Last time this ran": open latest kept trace, or fall back to whole-function timeline
    async _wftOpenLastRun(key) {
      if (!key || !this._model) return;
      if (!(await this._openRuns({ tab: 'runs' }))) return;
      const idx = (this._runs || []).findIndex((r) => r.key === key);
      if (idx >= 0) {
        this._openRun(idx);
      } else {
        await this._wftTab('timeline');
        if (this._wft && this._wft.hours < 24) await this._wftWin(24);
      }
    },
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
    _renderRuns() {
      const box = this._$.drawer.querySelector('.runs');
      if (!box || (this._wft && this._wft.tab !== 'runs')) return;
      const runs = this._runs.slice(0, 100);
      if (!runs.length) { this._put(box, `<div class="muted pad">${T('no_stored_runs_yet_for')}</div>`); return; }
      this._put(box, `<div class="muted pad small">${T('every_automation_and_script_in')}</div>${runs.map((r, i) => {
          const n = this._model && this._model.nodes.get(r.key), o = OUTCOME(r);
          return `<button class="run ${o.cls}" data-run="${i}" data-key="${esc(r.key)}"><span class="rt">${esc(clock(r.timestamp && r.timestamp.start))}</span>`
            + `<span class="rn"><b>${esc(n ? n.name : r.item_id)}</b><span>${esc(r.trigger || (r.domain === 'script' ? 'started' : ''))}</span></span>`
            + `<span class="ro" title="${esc(o.text)}">${esc(o.text)}</span></button>`;
        }).join('')}`);
    },
    // a run lights its path on the board (4.5); its trace is a click away in the bar
    _openRun(i) {
      const r = this._runs[i];
      if (!r) return;
      this._$.drawer.querySelectorAll('.run.on').forEach((x) => x.classList.remove('on'));
      const row = this._$.drawer.querySelector(`.run[data-run="${i}"]`);
      if (row) row.classList.add('on');
      this._showRun({ kind: 'run', key: r.key, t: Date.parse((r.timestamp && r.timestamp.start) || '') || Date.now(), run: { domain: r.domain, item_id: r.item_id, run_id: r.run_id } }, null);
    },

    // ---- the function debugger (9.4): a timeline of what happens to the function while the panel is open, with
    // what caused each step. Picking a step lights the chain that led to it on the board, one step at a time.
    _dbgNew(label) { return { label, rec: false, entries: [], byId: new Map(), subs: [], poll: null, since: Date.now(), users: new Map(), seen: null, ents: new Set(), logbook: null }; },
    async _openDebug() {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      if (!this._leaveDrawerMode()) return;
      this._capture = null;
      this._drawer = { mode: 'debug' };
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${T('debug', { fnName: esc(this._fnName(label)) })}</span><span class="rec" title="${T('the_debugger_records_while_this')}"><i></i>${T('recording')}</span>${btn({ kind: 'icon', act: 'dbg-mon', icon: 'mdi:monitor-eye', label: T('add_a_monitor_box_the') })}${btn({ kind: 'icon', act: 'dbg-clear', icon: 'mdi:broom', label: T('clear_the_timeline') })}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="dbg"><div class="dflt"></div><div class="dwhy" hidden></div><div class="dtl"><div class="muted pad">${T('reading_the_last_15_minutes')}</div></div></div>`);
      this._fitLitbar();
      if (!this._dbg || this._dbg.label !== label) this._dbg = this._dbgNew(label);
      await this._dbgStart();
      this._renderDbg();
      this._renderWhy();
    },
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
      const c = this._haConn, back = new Date(Date.now() - DBG_BACK).toISOString(), ents = this._dbgEntities();
      g.ents = new Set(ents);
      if (g.entries.length) this._dbgAdd({ kind: 'note', t: Date.now(), text: T('recording_again') });
      // this session's own tests (events have no entity, so the logbook below doesn't list them)
      this._testsSince(Date.now() - DBG_BACK).forEach((x) => this._dbgAdd(Object.assign({ id: 'test:' + x.t + ':' + x.key }, x)));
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
      // every run, also the ones a condition stopped, from the traces
      await this._dbgTraces();
      if (g.rec) this._clock.every('dbg-poll', 4000, () => this._dbgTraces()); else this._clock.cancel('dbg-poll');
      if (!g.users.size) this._ws({ type: 'config/auth/list' }).then((us) => { (us || []).forEach((u) => g.users.set(u.id, u.name)); this._renderDbgSoon(); }, () => {});
    },
    // the open debugger follows the open function (another function: start again; new members: listen for them too)
    _dbgFollow(label) {
      if (!this._drawer || this._drawer.mode !== 'debug') return;
      const g = this._dbg;
      if (!g || g.label !== label) { this._dbgStop(true); this._dbg = null; this._openDebug(); }
      else if (g.rec) {
        // new members: listen for them too
        const ents = this._dbgEntities();
        if (ents.length !== g.ents.size || ents.some((k) => !g.ents.has(k))) { this._dbgStop(true); this._dbgStart(); }
      }
    },
    // back on the page: an open debugger records again
    _dbgResume() { if (this._drawer && this._drawer.mode === 'debug' && this._dbg && !this._dbg.rec) this._dbgStart(); },
    // a note from elsewhere (a test step, a trigger that would fire) while the debugger records this function
    _dbgNote(entry, anyFn) { const g = this._dbg; if (g && g.rec && (anyFn || g.label === (this._model && this._model.label))) this._dbgAdd(entry); },
    _dbgStop(quiet) {
      const g = this._dbg;
      if (!g || !g.rec) return;
      g.rec = false;
      this._clock.cancel('dbg-poll');
      g.subs.forEach((p) => this._ha.drop(p));
      g.subs = [];
      if (!quiet) this._dbgAdd({ kind: 'note', t: Date.now(), text: T('stopped_recording') });
    },
    _dbgAdd(e) {
      const g = this._dbg;
      if (!g) return null;
      // Clear starts the list again: what happened before it stays out, also when the traces are read again
      if (g.cleared && e.t && e.t < g.cleared) return null;
      if (!e.id) e.id = e.kind + ':' + (++this._dbgSeq);
      if (g.byId.has(e.id)) return g.byId.get(e.id);
      g.byId.set(e.id, e);
      // in time order: most arrive last, the 15 minutes read at the start can come in between
      let i = g.entries.length;
      while (i > 0 && g.entries[i - 1].t > e.t) i--;
      g.entries.splice(i, 0, e);
      if (g.entries.length > 500) g.byId.delete(g.entries.shift().id);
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
      return { kind: 'self', text: T('its_device_or_integration') };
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
        if (ev.message) this._dbgAdd({ kind: 'log', t, key: k || null, text: `${ev.name || (k ? this._nameOf(k) : '')} ${ev.message}`.trim(), by: this._dbgCause(ev) });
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
        const lists = await Promise.all(doms.map((dom) => this._ws({ type: 'trace/list', domain: dom }).then((l) => (l || []).map((r) => Object.assign({}, r, { domain: dom })), () => [])));
        const from = g.since - DBG_BACK;
        lists.flat().forEach((r) => {
          const key = ids.get(r.domain + ':' + r.item_id), t = Date.parse((r.timestamp && r.timestamp.start) || '') || 0;
          if (!key || t < from) return;
          const id = 'run:' + r.run_id, e = g.byId.get(id), upd = { state: r.state, exec: r.script_execution, err: r.error || null, nt: !!r.not_triggered };
          if (e) {
            if (e.state !== upd.state || e.exec !== upd.exec) { Object.assign(e, upd); if (!e.src && r.trigger) e.src = r.trigger; this._dbgExplain(e); this._renderDbgSoon(); }
            return;
          }
          this._dbgExplain(this._dbgAdd(Object.assign({ id, kind: 'run', t, key, run: { domain: r.domain, item_id: r.item_id, run_id: r.run_id }, src: r.trigger || '' }, upd)));
        });
      } finally { g.tracing = false; }
    },
    async _dbgExplain(e) {
      if (!e || e.why || e.explaining || e.state !== 'stopped' || !(e.nt || e.exec === 'failed_conditions' || e.exec === 'error' || e.err)) return;
      e.explaining = true;
      const tr = await this._ws({ type: 'trace/get', domain: e.run.domain, item_id: e.run.item_id, run_id: e.run.run_id }, { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null });
      e.explaining = false;
      if (!tr) return;
      e.why = whyStopped(tr, (x) => this._nameOf(x));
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
        if (g.logbook && !(d === 'counter' || d === 'proximity' || (d === 'sensor' && (s.attributes.unit_of_measurement || s.attributes.state_class)))) return;
        if (d === 'script') return;
        const cx = s.context || {}, run = this._dbgRunByCtx(cx.id), t = Date.parse(s.last_changed) || Date.now();
        const by = run ? { kind: run.run.domain === 'script' ? 'script' : 'auto', key: run.key, text: this._nameOf(run.key) }
          : this._sim.get(k) === cx.id ? { kind: 'user', text: T('a_test_simulated') } : cx.user_id ? { kind: 'user', text: this._userName(cx.user_id) } : { kind: 'self', text: T('its_device_or_integration') };
        this._dbgAdd({ id: 'st:' + k + ':' + t, kind: 'state', t, key: k, state: s.state, by });
      });
    },
    _renderDbgSoon() { this._clock.once('dbg', 200, () => this._renderDbg()); },
    _renderDbg() {
      const g = this._dbg, d = this._$.drawer;
      if (!g || !this._drawer || this._drawer.mode !== 'debug') return;
      const box = d.querySelector('.dtl'), fl = d.querySelector('.dflt'), rec = d.querySelector('.rec');
      if (!box) return;
      if (rec) rec.classList.toggle('on', !!g.rec);
      const F = DBG_FILTERS, cur = F[this._dbgFlt] ? this._dbgFlt : 'all';
      const count = (kinds) => g.entries.filter((e) => e.kind !== 'note' && (!kinds || kinds.includes(e.kind))).length;
      if (fl) fl.innerHTML = tabs({ act: 'dbg-flt', value: cur, label: T('dbg_show_a'), items: Object.entries(F).map(([k, [t, kinds]]) => [k, t, count(kinds)]) });
      const kinds = F[cur][1], list = g.entries.filter((e) => !kinds || kinds.includes(e.kind) || e.kind === 'note');
      const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      this._put(box, list.length ? list.map((e) => this._dbgRow(e)).join('')
        : `<div class="muted pad">${T('nothing_yet_whatever_happens_to')}</div>`);
      if (atEnd || !this._dbgScrolled) { box.scrollTop = box.scrollHeight; this._dbgScrolled = true; }
    },
    _dbgRow(e) {
      const nm = (k) => (k ? this._boxName(k) : '');
      if (e.kind === 'note') return `<div class="dbrow note"><span class="rt">${esc(clockShort(e.t))}</span><span class="dm">${esc(e.text)}</span></div>`;
      let main = '', sub = '', cls = '';
      if (e.kind === 'state') { main = `${nm(e.key)} → ${this._fmtState(e.key, e.state)}`; sub = e.by ? T('by', { text: e.by.text }) : ''; }
      else if (e.kind === 'run') {
        const o = e.nt ? { text: T('didn_t_fire_2'), cls: 'muted' } : !e.exec && e.state === 'running' ? { text: T('running'), cls: 'blue' } : OUTCOME({ state: e.state, script_execution: e.exec, error: e.err });
        main = `${nm(e.key)} · ${o.text.charAt(0).toLowerCase() + o.text.slice(1)}`; cls = o.cls;
        sub = (e.by && (e.by.kind === 'auto' || e.by.kind === 'script') && e.by.key !== e.key ? T('started_by', { text: e.by.text }) : e.src ? T('triggered_by_2', { src: e.src }) : '') + (e.why ? ' · ' + e.why : '');
      } else if (e.kind === 'call') { main = e.svc + (e.ents && e.ents.length ? ' → ' + e.ents.map(nm).join(', ') : ''); sub = e.by ? T('by', { text: e.by.text }) : ''; }
      else { main = e.text || ''; sub = e.by ? T('by', { text: e.by.text }) : e.kind === 'test' ? T('from_this_board') : ''; }
      return `<button class="dbrow k-${e.kind} ${cls} ${this._dbgSel === e.id ? 'on' : ''}" data-act="dbg-pick" data-id="${esc(e.id)}" data-key="${esc(e.key || '')}">`
        + `<span class="rt">${esc(clockShort(e.t))}</span><ha-icon icon="${DBG_ICON[e.kind] || 'mdi:circle-small'}"></ha-icon><span class="dm"><b>${esc(main)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></button>`;
    },
    async _dbgPick(id) {
      const g = this._dbg, e = g && g.byId.get(id);
      if (!e) return;
      this._dbgSel = id;
      this._renderDbg();
      const steps = this._dbgChain(e);
      if (e.kind === 'run') await this._showRun(e, steps);
      else this._lightSteps(steps);
    },
    // what led to a step, as far back as the timeline goes: a change was made by a run, a run was set off by a change
    _dbgChain(e0) {
      const g = this._dbg, steps = [e0], seen = new Set([e0.id]);
      if (!g) return steps;
      const last = (pred, before, within) => {
        for (let i = g.entries.length - 1; i >= 0; i--) {
          const x = g.entries[i];
          if (x === before || seen.has(x.id) || x.kind === 'note' || x.t > before.t + 150) continue;
          if (before.t - x.t > (within || 600000)) break;
          if (pred(x)) return x;
        }
        return null;
      };
      let cur = e0;
      for (let n = 0; n < 12 && cur; n++) {
        let prev = null;
        if (cur.by && (cur.by.kind === 'auto' || cur.by.kind === 'script') && cur.by.key && cur.by.key !== cur.key) prev = last((x) => x.kind === 'run' && x.key === cur.by.key, cur);
        if (!prev && cur.kind === 'run') { const src = srcKey(cur.src); if (src) prev = last((x) => (x.kind === 'state' || x.kind === 'test' || x.kind === 'call') && x.key === src, cur, 60000); }
        if (!prev && cur.kind === 'state' && cur.by && cur.by.kind === 'user') prev = last((x) => (x.kind === 'test' || x.kind === 'call') && (x.key === cur.key || (x.ents || []).includes(cur.key)), cur, 5000);
        if (!prev) break;
        steps.unshift(prev); seen.add(prev.id); cur = prev;
      }
      return steps;
    },
    // a run on the board (4.5): its trigger arrow and the arrows to what it actually called, with its trace a click away
    async _showRun(e, steps) {
      const r = e.run;
      let tr = null;
      try { tr = await this._ws({ type: 'trace/get', domain: r.domain, item_id: r.item_id, run_id: r.run_id }); }
      catch (err) { this._toast(T('could_not_read_its_trace', { err: (err && (err.message || err.code)) || err })); }
      if (!this._model) return;
      const path = tr ? runPath(e.key, tr, this._model.edges) : { keys: [e.key], edges: [] };
      let chain = steps || [e];
      // an event trigger carries what fired it (a timer, say): follow the chain from that change
      const tv = tr && trigVar(tr), from = tv && ((tv.event && tv.event.data && tv.event.data.entity_id) || tv.entity_id);
      if (this._dbg && chain.length === 1 && typeof from === 'string') {
        const before = this._dbg.entries.slice().reverse().find((x) => x.kind === 'state' && x.key === from && x.t <= e.t + 150 && e.t - x.t < 60000);
        if (before) chain = this._dbgChain(before).concat([e]);
      }
      this._lightSteps(chain, { keys: path.keys, edges: path.edges, e, tr });
    },

};
