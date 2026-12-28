import { btn, causeChain, causeRows, clock, esc, helpBtn, HIST_SPANS, looked, P, sameValue, section, T, tlFromCause, tlLit, tlLitAt, tlStep } from '../lib/index.js';

// how many of a box's changes or runs are listed, and how far back they are looked for: a day, and only with none in it a week,
// then as far as History goes
const CZ_FEW = 12, CZ_DAYS = [1, 7, HIST_SPANS[HIST_SPANS.length - 1] / 24], DAY = 864e5;

export const causePart = {
    /* ======================================================================================================
       part: cause: Why? (0.26.0). From a box's More: why an entity is as it is, or what started an automation's or
       script's run. Its changes (or runs) of the last day (further back with none in it) from the logbook, up to now or to the
       moment it was asked about; the one picked followed back through
       what caused it (lib/cause.js: each change's origin in the logbook, each run's trace while Home Assistant keeps it,
       else its source), across functions and as far as the logbook goes, to a person, a device, a time or an event. Read
       only. The chain is a timeline (0.37.0): stepping back goes to what caused the step picked, and the board lights
       what led to it where its steps are boxes; the step picked opens its function or its trace.
       It is part of the History lens: its ← goes back to History. Owns _cz (PARTS): { key, logic, list, at, chain,
       step (the chain's step picked), lit (this chain lit the board), back (History as it was left), asked (of a moment, not of
       now), when (ms: that moment, where what is listed ends there; null: up to now), saw (what it was then, as the one who asks
       has it from a run's trace), days (how far back was read), none (nothing at that moment: said over what there is),
       failed (the logbook couldn't be read),
       busy, err, users, rows (a read's answers, by entity and window) }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'cause': () => { this._openCause(this._sel); },
          'cause-pick': (el) => { this._causePick(+el.dataset.i); },
          'cause-step': (el) => { this._causeAt(+el.dataset.i); },
          'tl-first': (el) => { this._tlGo(el.dataset.tl, 'first'); },
          'tl-back': (el) => { this._tlGo(el.dataset.tl, 'back'); },
          'tl-fwd': (el) => { this._tlGo(el.dataset.tl, 'forward'); },
          'tl-last': (el) => { this._tlGo(el.dataset.tl, 'last'); },
          'cause-on': () => { this._causeOn(); },
          'cause-back': () => { this._causeBack(); },
          'cause-light': () => { this._causeLight(); },
          'cause-trace': (el) => { this._causeTrace(el.dataset.key, el.dataset.rid); },
          'cause-go': (el) => { this._findGo(el.dataset.key, el.dataset.label); },
        },
      };
    },
    // o.at (ms): asked of a moment (a row of History): what is listed ends there, and the change or run of that moment is the
    // one picked; else the newest. o.so: asked why it was as it was then: the newest change up to that moment, however long
    // before (never one after it: 0.39.0b9), and o.state is what a run saw it as. o.back: History is as it was left, to go back to.
    async _openCause(key, o = {}) {
      const n = key && this._model && this._model.nodes.get(key);
      if (!n || !this._hass.states[key]) return;
      this._capture = null;
      const logic = n.domain === 'automation' || n.domain === 'script', now = Date.now(), when = o.at && (o.so || now - o.at > 60000) ? o.at : null;
      const z = this._cz = { key, logic, list: null, at: 0, chain: null, step: 0, lit: false, busy: true, err: '', back: !!o.back, asked: !!o.at, when, saw: o.so && o.state != null ? String(o.state) : null, days: CZ_DAYS[0], none: false, failed: false, users: (this._cz && this._cz.users) || null, rows: new Map() };
      this._dw.open('cause', { key });
      this._$.drawer.hidden = false;
      this._causeDraw();
      this._fitLitbar();
      // (0.39.0b8: up to the moment asked about, not only the 24 hours before now: a row of last week had nothing here)
      const to = when ? when + (o.so ? 1000 : 2500) : now;
      let list = [];
      for (const d of CZ_DAYS) {
        z.days = d;
        list = causeRows(await this._causeRows(key, to - d * DAY, to), { logic, at: o.so ? when : null });
        if (this._cz !== z) return;
        if (list.length || z.failed) break;
      }
      z.list = list.slice(0, CZ_FEW);
      if (!z.users) this._ws({ type: 'config/auth/list' }, { optional: 'names of people are a nicety', fallback: [] }).then((us) => { if (this._cz === z) { z.users = new Map((us || []).map((u) => [u.id, u.name])); this._causeDraw(); } });
      // asked of a moment: the row nearest it, when one is within two seconds; else that there is none of it is said, and
      // none is picked for it
      let i = 0;
      if (o.at && !o.so && z.list.length) {
        const d = z.list.map((r) => Math.abs(r.when * 1000 - o.at)), best = d.indexOf(Math.min(...d));
        if (d[best] <= 2000) i = best; else if (when) { z.none = true; i = -1; }
      }
      await this._causePick(i);
    },
    // back to History: as it was left when Why? was asked there, else that of this piece
    _causeBack() {
      const z = this._cz;
      if (z) this._openDebug(z.back ? { keep: true } : { key: z.key });
    },
    // a box's logbook rows in a window (ms), read once per window
    async _causeRows(ent, from, to) {
      const z = this._cz, k = ent + '|' + Math.round(from / 1000) + '|' + Math.round(to / 1000);
      if (z && z.rows.has(k)) return z.rows.get(k);
      const r = await this._ws({ type: 'logbook/get_events', start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString(), entity_ids: [ent] },
        { optional: 'the logbook may be turned off, or not keep this entity', fallback: null });
      const rows = Array.isArray(r) ? r : [];
      if (z && !Array.isArray(r)) z.failed = true;
      if (z) z.rows.set(k, rows);
      return rows;
    },
    async _causePick(i) {
      const z = this._cz;
      if (!z || !z.list) return;
      z.at = i;
      const row0 = z.list[i];
      if (!row0) { z.busy = false; z.chain = null; this._causeDraw(); return; }
      await this._causeFrom({ kind: z.logic ? 'run' : 'state', key: z.key, row: row0 });
    },
    async _causeFrom(start) {
      const z = this._cz;
      z.busy = true; z.chain = null; z.err = ''; z.step = 0;
      // what an earlier chain lit isn't this one's
      if (z.lit) { z.lit = false; this._clearLit(); }
      this._causeDraw();
      let chain = null;
      try {
        chain = await causeChain(start, {
          rows: (ent, from, to) => this._causeRows(ent, from, to),
          trace: (ref) => this._ws(Object.assign({ type: 'trace/get' }, ref), { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null }),
        });
      } catch (e) { if (this._cz === z) z.err = String((e && e.message) || e); }
      if (this._cz !== z) return;
      z.busy = false; z.chain = chain;
      this._causeDraw();
    },
    // "it goes further back": on from the oldest change the chain reached
    async _causeOn() {
      const z = this._cz, last = z && z.chain && z.chain.filter((s) => s.kind === 'state' || s.kind === 'run').pop();
      if (last && last.row) await this._causeFrom({ kind: last.kind, key: last.key, row: last.row });
    },
    _causeName(k) { return this._boxName ? this._boxName(k) : this._nameOf(k); },
    _causeUser(id) {
      if (this._hass.user && id === this._hass.user.id) return T('you');
      return (this._cz && this._cz.users && this._cz.users.get(id)) || T('a_user');
    },
    // the functions an item is in, as chips that open it there
    _causeWhere(k) {
      const e = this._entMap.get(k), fset = new Set(this._data.functions), cur = this._data.ui.current;
      const fns = ((e && e.labels) || []).filter((l) => fset.has(l));
      if (fns.includes(cur)) return [btn({ kind: 'text', act: 'cause-go', icon: 'mdi:crosshairs-gps', text: T('prob_show'), data: { key: k, label: cur } })];
      return fns.slice(0, 1).map((l) => btn({ kind: 'text', act: 'cause-go', icon: 'mdi:sitemap-outline', text: T('cz_in_fn', { fn: this._fnName(l) }), data: { key: k, label: l } }));
    },
    // a step in words: its icon, what happened, the line under it, and what can be done from it
    _causeWords(s) {
      const nm = (k) => this._causeName(k);
      let icon = 'mdi:circle-small', main = '', sub = '', acts = [];
      if (s.kind === 'state') {
        icon = 'mdi:swap-horizontal';
        main = T('cz_changed', { name: nm(s.key), state: this._fmtState(s.key, s.state) });
        acts = this._causeWhere(s.key);
      } else if (s.kind === 'run') {
        icon = s.key.startsWith('script.') ? 'mdi:script-text-outline' : 'mdi:robot-outline';
        main = s.t ? T('cz_ran', { name: nm(s.key) }) : T('cz_ran_before', { name: nm(s.key) });
        const trig = s.trig && s.trig.entity ? T('cz_trig_state', { name: nm(s.trig.entity), state: s.trig.to == null ? '' : this._fmtState(s.trig.entity, s.trig.to) })
          : s.source && s.source !== 'started' ? T('cz_trig', { source: s.source }) : '';
        sub = [trig, s.run && !s.kept ? T('cz_not_kept') : ''].filter(Boolean).join(' · ');
        acts = (s.kept && s.run ? [btn({ kind: 'text', act: 'cause-trace', icon: 'mdi:timeline-clock-outline', text: T('cz_trace'), data: { key: s.key, rid: s.run.run_id } })] : []).concat(this._causeWhere(s.key)).slice(0, 2);
      } else if (s.kind === 'user') {
        icon = 'mdi:account';
        const who = this._causeUser(s.user), Who = who.charAt(0).toUpperCase() + who.slice(1);
        main = s.svc ? T('cz_user_svc', { who: Who, svc: s.svc }) : T('cz_user', { who: Who });
      } else if (s.kind === 'action') { icon = 'mdi:play-circle-outline'; main = T('cz_action', { svc: s.svc || '?' }); }
      else if (s.kind === 'device') { icon = 'mdi:chip'; main = T('cz_device', { name: nm(s.key) }); }
      else if (s.kind === 'event') { icon = 'mdi:lightning-bolt-outline'; main = T('cz_event', { event: s.event }); }
      else if (s.kind === 'trigger') { icon = 'mdi:clock-outline'; main = T('cz_started_by', { source: s.source || '?' }); }
      else if (s.kind === 'gone') { icon = 'mdi:history'; main = T('cz_gone', { name: nm(s.key) }); }
      else if (s.kind === 'more') { icon = 'mdi:dots-horizontal'; main = T('cz_more'); acts = [btn({ kind: 'text', act: 'cause-on', icon: 'mdi:arrow-left', text: T('cz_more_btn') })]; }
      return { icon, main, sub, acts };
    },
    // (0.37.0) The chain is a timeline: its steps are the timeline's rows, newest first, one of them picked (the
    // change asked about, to begin with). What can be done from a step is under it while it's the one picked (a
    // chain that goes further back always offers to follow it).
    _causeChainHtml() {
      const z = this._cz, rows = tlFromCause(z.chain), at = tlStep(rows.map((r) => r.id).reverse(), 'cz:' + z.step);
      const words = rows.map((r) => this._causeWords(r.from));
      const list = rows.map((r, i) => {
        const w = words[i], on = i === z.step;
        return this._tlRowHtml(r, { time: r.t ? clock(new Date(r.t).toISOString()) : '', icon: w.icon, main: w.main, sub: w.sub, on, cls: 'czrow cz-' + r.from.kind,
          attrs: ` type="button" data-act="cause-step" data-i="${i}" data-key="cz-${i}" aria-pressed="${on}"` })
          + (w.acts.length && (on || r.from.kind === 'more') ? `<div class="czacts" data-key="cza-${i}">${w.acts.join('')}</div>` : '');
      }).join('');
      return this._tlBarHtml('cause', at, words[z.step] ? words[z.step].main : '') + `<div class="czchain">${list}</div>`;
    },
    // a step of the bar: the chain in time order, so back is to what caused the step picked
    _causeGo(dir) {
      const z = this._cz;
      if (!z || !z.chain || z.busy) return;
      const at = tlStep(tlFromCause(z.chain).map((r) => r.id).reverse(), 'cz:' + z.step, dir);
      if (at.id != null) this._causeAt(+at.id.slice(3));
    },
    // pick a step of the chain (0: the change asked about); the board shows that moment
    _causeAt(i) {
      const z = this._cz;
      if (!z || !z.chain || !z.chain[i] || z.busy) return;
      z.step = i;
      this._causeDraw();
      this._causeShow();
    },
    // the chain's steps that can be boxes, oldest first
    _causeSteps(chain) {
      return chain.filter((s) => (s.kind === 'state' || s.kind === 'run') && s.key).slice().reverse().map((s) => ({ kind: s.kind, key: s.key, state: s.state, t: s.t || 0 }));
    },
    // The moment picked, on the board: what led to it lit at once (no replay), the step itself as "now". Steps that
    // aren't boxes of the open function light nothing; with none lit, what was lit goes.
    _causeShow() {
      const z = this._cz, m = this._model;
      if (!z || !z.chain || !m) return;
      const all = this._causeSteps(z.chain), upto = this._causeSteps(z.chain.slice(z.step)).length;
      const lit = tlLit(all.slice(0, upto), (k) => m.nodes.has(k), m.edges);
      this._clock.cancel('lit');
      if (!lit.keys.length) { if (z.lit) this._clearLit(); z.lit = false; return; }
      const at = tlLitAt(lit, lit.keys.length);
      if (!z.lit) this._frameKeys(this._causeSteps(z.chain).map((s) => s.key));
      z.lit = true;
      this._sel = null;
      this._lit = { keys: at.keys, edges: at.edges, now: at.now };
      this._applyFocus();
      this._litBar(all, upto);
    },
    _causeDraw() {
      const z = this._cz, d = this._$.drawer;
      if (!z || !this._dw.state || this._dw.state.mode !== 'cause') return;
      const name = esc(this._causeName(z.key)), st = this._hass.states[z.key];
      // (asked about a moment: as it was then, by the run that asked or by the change picked; (0.39.0b9) not known, that isn't said, and
      // never as it is now)
      const row0 = z.list && z.list[z.at], was = z.logic ? null : z.saw != null && z.at === 0 ? z.saw : row0 ? row0.state : null;
      const title = z.logic ? T('cz_title_run', { name }) : was != null && (z.asked || z.at !== 0) ? T('cz_title_was', { name, state: esc(this._stLow(z.key, was)) }) : z.asked ? T('cz_title_when', { name }) : T('cz_title', { name, state: esc(st ? this._fmtState(z.key, st.state) : '') });
      const span = z.when ? P('cz_span_to', z.days, { t: esc(clock(new Date(z.when).toISOString())) }) : P('cz_span', z.days);
      // (what the run saw isn't what the logbook's last change before it says: something in between isn't there)
      const differs = z.saw != null && z.at === 0 && row0 && !sameValue(z.saw, row0.state) ? `<p class="muted czat czdiff" role="status">${T('cz_differs', { saw: esc(this._stLow(z.key, z.saw)), was: esc(this._stLow(z.key, row0.state)) })}</p>` : '';
      let list = '', chain = '';
      if (!z.list) list = `<p class="muted">${T('cz_reading')}</p>`;
      else if (!z.list.length) {
        const how = looked({ of: 1, found: 0, failed: z.failed });
        list = `<p class="muted">${how === 'cant' ? T('cz_cant') : z.logic ? T('cz_no_runs', { span }) : T('cz_no_changes', { span })}</p>`;
      } else {
        list = `<div class="czlist" role="group" aria-label="${z.logic ? T('cz_runs_h') : T('cz_changes_h')}">${z.list.map((r, i) => this._tlRowHtml(
          { kind: z.logic ? 'run' : 'state', tone: '' },
          { time: clock(new Date(r.when * 1000).toISOString()), icon: z.logic ? 'mdi:play-outline' : 'mdi:swap-horizontal', main: z.logic ? T('cz_run_row') : this._fmtState(z.key, r.state),
            sub: z.logic && r.source ? r.source : '', on: i === z.at, cls: 'czpick', attrs: ` type="button" data-act="cause-pick" data-i="${i}" data-key="czp-${i}" aria-pressed="${i === z.at}"` })).join('')}</div>`;
        if (z.none) chain = `<p class="muted czat" role="status">${T('cz_not_at', { t: esc(clock(new Date(z.when).toISOString())) })}</p>`;
        else if (z.busy) chain = `<div class="muted pad" role="status">${T('cz_following')}</div>`;
        else if (z.err) chain = `<p class="lgerr" role="alert">${esc(z.err)}</p>`;
        else if (z.chain) {
          chain = section({ key: 'chain', title: T('cz_chain_h'), body: `<p class="vnote">${T('cz_chain_note')}</p>${this._causeChainHtml()}`
            + (z.chain.some((s) => s.key && this._model && this._model.nodes.has(s.key)) ? btn({ kind: 'secondary', act: 'cause-light', icon: 'mdi:lightbulb-on-outline', text: T('cz_light') }) : '') });
        }
      }
      const listSec = z.list && z.list.length ? section({ key: 'list', title: z.logic ? P('cz_runs_n', z.list.length) : P('cz_changes_n', z.list.length), body: list + differs }) : list;
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'cause-back', icon: 'mdi:arrow-left', label: T('back_to_runs') })}<span class="dtitle">${title}</span>${helpBtn('debugging#why-is-it-on', T('cz_help'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="cause"><p class="vnote">${z.logic ? T('cz_lead_run', { span }) : T('cz_lead', { span })}</p>${listSec}${chain}</div>`);
    },
    // the chain on the board, oldest first, as far as its steps are boxes in the open function
    _causeLight() {
      const z = this._cz;
      if (!z || !z.chain) return;
      z.lit = true;
      this._lightSteps(this._causeSteps(z.chain));
    },
    _causeTrace(key, runId) {
      const n = (this._model && this._model.nodes.get(key)) || this._mkNode(key, 'outside'), id = this._itemId(n);
      if (!id) return;
      this._openDrawer(`/config/${n.domain}/trace/${encodeURIComponent(id)}?run_id=${encodeURIComponent(runId)}`, T('traces', { name: n.name }));
    },
};
