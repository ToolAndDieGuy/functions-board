import { btn, causeChain, clock, esc, helpBtn, isRunRow, P, row, section, T } from '../lib/index.js';

// how far back a box's changes and runs are listed, and how many
const CZ_BACK = 24 * 3600 * 1000, CZ_FEW = 12;

export const causePart = {
    /* ======================================================================================================
       part: cause: Why? (0.26.0). From a box's More: why an entity is as it is, or what started an automation's or
       script's run. Its changes (or runs) of the last 24 hours from the logbook; the one picked followed back through
       what caused it (lib/cause.js: each change's origin in the logbook, each run's trace while Home Assistant keeps it,
       else its source), across functions and as far as the logbook goes, to a person, a device, a time or an event. Read
       only. The chain lights up on the board where its steps are boxes; each step opens its function or its trace.
       Owns _cz (PARTS): { key, logic, list, at, chain, busy, err, users, rows (a read's answers, by entity and window) }.
       ====================================================================================================== */
    async _openCause(key) {
      const n = key && this._model && this._model.nodes.get(key);
      if (!n || !this._hass.states[key]) return;
      this._capture = null;
      const logic = n.domain === 'automation' || n.domain === 'script';
      const z = this._cz = { key, logic, list: null, at: 0, chain: null, busy: true, err: '', users: (this._cz && this._cz.users) || null, rows: new Map() };
      this._dw.open('cause', { key });
      this._$.drawer.hidden = false;
      this._causeDraw();
      this._fitLitbar();
      const now = Date.now(), rows = await this._causeRows(key, now - CZ_BACK, now);
      if (this._cz !== z) return;
      z.list = rows.filter((r) => (logic ? isRunRow(r) : r.state != null && !isRunRow(r))).sort((a, b) => b.when - a.when).slice(0, CZ_FEW);
      if (!z.users) this._ws({ type: 'config/auth/list' }, { optional: 'names of people are a nicety', fallback: [] }).then((us) => { if (this._cz === z) { z.users = new Map((us || []).map((u) => [u.id, u.name])); this._causeDraw(); } });
      await this._causePick(0);
    },
    // a box's logbook rows in a window (ms), read once per window
    async _causeRows(ent, from, to) {
      const z = this._cz, k = ent + '|' + Math.round(from / 1000) + '|' + Math.round(to / 1000);
      if (z && z.rows.has(k)) return z.rows.get(k);
      const r = await this._ws({ type: 'logbook/get_events', start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString(), entity_ids: [ent] },
        { optional: 'the logbook may be turned off, or not keep this entity', fallback: [] });
      const rows = Array.isArray(r) ? r : [];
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
      z.busy = true; z.chain = null; z.err = '';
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
    // a step in words
    _causeStep(s, i) {
      const nm = (k) => esc(this._causeName(k)), when = (t) => (t ? esc(clock(new Date(t).toISOString())) : '');
      let icon = 'mdi:circle-small', title = '', sub = '', acts = [];
      if (s.kind === 'state') {
        icon = 'mdi:swap-horizontal';
        title = T('cz_changed', { name: nm(s.key), state: esc(this._fmtState(s.key, s.state)) });
        sub = when(s.t);
        acts = this._causeWhere(s.key);
      } else if (s.kind === 'run') {
        icon = s.key.startsWith('script.') ? 'mdi:script-text-outline' : 'mdi:robot-outline';
        title = s.t ? T('cz_ran', { name: nm(s.key) }) : T('cz_ran_before', { name: nm(s.key) });
        const trig = s.trig && s.trig.entity ? T('cz_trig_state', { name: nm(s.trig.entity), state: esc(s.trig.to == null ? '' : this._fmtState(s.trig.entity, s.trig.to)) })
          : s.source && s.source !== 'started' ? T('cz_trig', { source: esc(s.source) }) : '';
        sub = [when(s.t), trig, s.run && !s.kept ? T('cz_not_kept') : ''].filter(Boolean).join(' · ');
        acts = (s.kept && s.run ? [btn({ kind: 'text', act: 'cause-trace', icon: 'mdi:timeline-clock-outline', text: T('cz_trace'), data: { key: s.key, rid: s.run.run_id } })] : []).concat(this._causeWhere(s.key)).slice(0, 2);
      } else if (s.kind === 'user') {
        icon = 'mdi:account';
        const who = this._causeUser(s.user), Who = who.charAt(0).toUpperCase() + who.slice(1);
        title = s.svc ? T('cz_user_svc', { who: esc(Who), svc: esc(s.svc) }) : T('cz_user', { who: esc(Who) });
      } else if (s.kind === 'action') { icon = 'mdi:play-circle-outline'; title = T('cz_action', { svc: esc(s.svc || '?') }); }
      else if (s.kind === 'device') { icon = 'mdi:chip'; title = T('cz_device', { name: nm(s.key) }); }
      else if (s.kind === 'event') { icon = 'mdi:lightning-bolt-outline'; title = T('cz_event', { event: esc(s.event) }); }
      else if (s.kind === 'trigger') { icon = 'mdi:clock-outline'; title = T('cz_started_by', { source: esc(s.source || '?') }); }
      else if (s.kind === 'gone') { icon = 'mdi:history'; title = T('cz_gone', { name: nm(s.key) }); }
      else if (s.kind === 'more') { icon = 'mdi:dots-horizontal'; title = T('cz_more'); acts = [btn({ kind: 'text', act: 'cause-on', icon: 'mdi:arrow-left', text: T('cz_more_btn') })]; }
      return row({ key: 'cz-' + i, cls: 'czrow cz-' + s.kind, lead: `<ha-icon icon="${icon}"></ha-icon>`, title, sub, actions: acts });
    },
    _causeDraw() {
      const z = this._cz, d = this._$.drawer;
      if (!z || !this._dw.state || this._dw.state.mode !== 'cause') return;
      const name = esc(this._causeName(z.key)), st = this._hass.states[z.key];
      const title = z.logic ? T('cz_title_run', { name }) : T('cz_title', { name, state: esc(st ? this._fmtState(z.key, st.state) : '') });
      let list = '', chain = '';
      if (!z.list) list = `<div class="muted pad">${T('cz_reading')}</div>`;
      else if (!z.list.length) list = `<div class="muted pad">${z.logic ? T('cz_no_runs') : T('cz_no_changes')}</div>`;
      else {
        list = `<div class="czlist" role="group" aria-label="${z.logic ? T('cz_runs_h') : T('cz_changes_h')}">${z.list.map((r, i) => row({
          key: 'czp-' + i, act: 'cause-pick', data: { i }, pressed: i === z.at, cls: 'czpick',
          title: esc(z.logic ? T('cz_run_row', { time: clock(new Date(r.when * 1000).toISOString()) }) : `${this._fmtState(z.key, r.state)} · ${clock(new Date(r.when * 1000).toISOString())}`),
          sub: z.logic && r.source ? esc(r.source) : '',
        })).join('')}</div>`;
        if (z.busy) chain = `<div class="muted pad" role="status">${T('cz_following')}</div>`;
        else if (z.err) chain = `<p class="lgerr" role="alert">${esc(z.err)}</p>`;
        else if (z.chain) {
          chain = section({ key: 'chain', title: T('cz_chain_h'), body: `<p class="vnote">${T('cz_chain_note')}</p><div class="czchain">${z.chain.map((s, i) => this._causeStep(s, i)).join('<div class="czarr" aria-hidden="true"><ha-icon icon="mdi:arrow-up"></ha-icon></div>')}</div>`
            + (z.chain.some((s) => s.key && this._model && this._model.nodes.has(s.key)) ? btn({ kind: 'secondary', act: 'cause-light', icon: 'mdi:lightbulb-on-outline', text: T('cz_light') }) : '') });
        }
      }
      const listSec = z.list && z.list.length ? section({ key: 'list', title: z.logic ? P('cz_runs_n', z.list.length) : P('cz_changes_n', z.list.length), body: list }) : list;
      this._put(d, `<div class="dhead"><span class="dtitle">${title}</span>${helpBtn('debugging#why-is-it-on', T('cz_help'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="cause"><p class="vnote">${z.logic ? T('cz_lead_run') : T('cz_lead')}</p>${listSec}${chain}</div>`);
    },
    // the chain on the board, oldest first, as far as its steps are boxes in the open function
    _causeLight() {
      const z = this._cz;
      if (!z || !z.chain) return;
      const steps = z.chain.filter((s) => (s.kind === 'state' || s.kind === 'run') && s.key).slice().reverse().map((s) => ({ kind: s.kind, key: s.key, state: s.state, t: s.t || 0 }));
      this._lightSteps(steps);
    },
    _causeTrace(key, runId) {
      const n = (this._model && this._model.nodes.get(key)) || this._mkNode(key, 'outside'), id = this._itemId(n);
      if (!id) return;
      this._openDrawer(`/config/${n.domain}/trace/${encodeURIComponent(id)}?run_id=${encodeURIComponent(runId)}`, T('traces', { name: n.name }));
    },
};
