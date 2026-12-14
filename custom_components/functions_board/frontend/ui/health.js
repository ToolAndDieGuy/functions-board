import { P, T, ORPHAN_DOMAINS, btn, unhtml, dialog, dialogFoot, errText, esc, findConfigIssues, findConflicts, findOrphans, findProblems, findRunIssues, row, section } from '../lib/index.js';

export const healthPart = {
    /* ======================================================================================================
       part: health: Home health (0.25.0), from the list's Tools: what's worth a look across the whole home, where
       Problems shows one function. Check every function (each function's saved checks replayed in the one sandbox,
       one after another, with progress and Cancel), then what the uses engine and the health checks find
       (lib/uses.js, lib/health.js): conflicts between automations, helpers nothing uses, configuration (couldn't load,
       no id, the same name, broken references outside any function) and runs (from the traces Home Assistant keeps).
       Read only: every action opens Home Assistant's own page or the function. Nothing here says something is safe
       to remove.
       Owns _hh (PARTS): { busy, err, res, run }; run: { i, n, label, stop, done: [{ label, failed, unsure, ok }] }.
       ====================================================================================================== */
    async _hhOpen() {
      const r = { busy: true, err: '', res: null, run: null };
      this._hh = r;
      this._hhDraw();
      try { await this._hhLoad(r); } catch (e) { if (this._hh === r) r.err = errText(e); }
      if (this._hh !== r) return;
      r.busy = false;
      this._hhDraw();
    },
    _hhClosed() {
      if (this._hh && this._hh.run) this._hh.run.stop = true;
      this._hh = null;
    },
    async _hhLoad(r) {
      const live = () => this._hh === r;
      const read = await this._usesRead({ dash: true, live });
      if (!read || !live()) return;
      const states = this._hass.states;
      const conflicts = findConflicts(read.logic, (x) => this._reached(x));
      const helpers = Object.keys(states).filter((k) => ORPHAN_DOMAINS.has(k.split('.')[0]) && !(states[k].attributes && states[k].attributes.restored));
      const orphans = findOrphans(helpers, read.uses);
      const config = findConfigIssues(read.logic.map((x) => {
        const st = states[x.id] || {};
        return { id: x.id, name: this._nameOf(x.id), state: st.state, hasId: x.id.startsWith('script.') || !!(st.attributes && st.attributes.id) };
      }));
      // broken references in automations and scripts that aren't in any function (those in one are its Problems)
      const loose = read.logic.filter((x) => !this._hhFns(x.id).length && x.cfg && (states[x.id] || {}).state !== 'unavailable');
      const broken = findProblems(loose.map((x) => ({ key: x.id, refs: x.refs })), [], this._probCtx(null)).filter((p) => p.sev === 'error');
      const traces = await this._ws({ type: 'trace/list', domain: 'automation' }, { optional: 'Home Assistant keeps traces only of automations with an id', fallback: [] });
      if (!live()) return;
      const byItem = new Map(Object.keys(states).filter((k) => k.startsWith('automation.') && states[k].attributes && states[k].attributes.id).map((k) => [String(states[k].attributes.id), k]));
      const runs = findRunIssues(Array.isArray(traces) ? traces : [], (i) => byItem.get(String(i)) || null);
      r.res = { conflicts, orphans, config, broken, runs, looked: read.looked };
    },
    // the functions an item is in
    _hhFns(id) {
      const e = this._entMap.get(id), fset = new Set(this._data.functions);
      return ((e && e.labels) || []).filter((l) => fset.has(l));
    },
    // "in Garage", "in Garage and Porch", "not in a function"
    _hhWhere(id) {
      const fns = this._hhFns(id);
      return fns.length ? T('hh_in', { fns: fns.map((l) => this._fnName(l)).join(', ') }) : T('hh_in_none');
    },
    _hhDraw() {
      const r = this._hh, m = this._$.modal;
      if (!r) return;
      m.hidden = false;
      let body;
      r.more = new Map();
      if (r.busy && !r.res) body = `<p class="muted" role="status">${T('hh_reading')}</p>`;
      else if (!r.res) body = '';
      else body = this._hhRunSec() + this._hhConflictSec() + this._hhOrphanSec() + this._hhConfigSec() + this._hhRunsSec();
      m.innerHTML = dialog({ help: 'home-health',
        cls: 'hhdlg', icon: 'mdi:heart-pulse', title: T('hh_title'), lead: T('hh_lead'), wide: true,
        body: (r.err ? `<p class="lgerr" role="alert">${esc(r.err)}</p>` : '') + `<div class="hhbody">${body}</div>`,
        foot: dialogFoot({ cancel: 'close' }),
      });
    },
    // a row's ⋮: the rest of its actions, kept until the dialog is drawn again (as Problems keeps its rows')
    _hhMoreBtn(k, items, what) {
      if (!items.length) return '';
      (this._hh.more || (this._hh.more = new Map())).set(k, items);
      return btn({ kind: 'icon', act: 'hh-more', icon: 'mdi:dots-vertical', data: { k }, label: T('prob_more_a', { what: unhtml(what) }) });
    },
    _hhMoreMenu(el) {
      const items = (this._hh && this._hh.more && this._hh.more.get(el.dataset.k)) || [];
      if (items.length) this._menu(el, items.map((x) => ({ act: x.act, icon: x.icon, text: x.text, data: x.data })));
    },
    _hhHead(text, n) { return `${text} <span class="hhn">${n}</span>`; },
    _hhNone(text) { return `<p class="muted hhnone">${text}</p>`; },
    // ---- check every function
    _hhRunSec() {
      const r = this._hh, run = r.run, withChecks = this._data.functions.filter((l) => this._checksOf(l).length);
      const last = this._data.ui.healthRun, ver = this._hass.config && this._hass.config.version;
      let body = `<p class="vnote">${T('hh_run_note')}</p>`;
      if (!withChecks.length) return section({ key: 'run', title: T('hh_run_title'), body: body + this._hhNone(T('hh_run_none')) });
      if (run && !run.end) {
        body += `<div class="hhprog" role="status">${T('hh_run_progress', { i: run.i + 1, n: run.n, name: esc(this._fnName(run.label)) })}</div>`
          + btn({ kind: 'secondary', act: 'hh-run-stop', icon: 'mdi:stop', text: run.stop ? T('hh_run_stopping') : T('hh_run_stop'), disabled: run.stop });
      } else {
        if (last && last.ha && ver && last.ha !== ver) body += `<p class="hhnew">${T('hh_run_updated', { was: esc(last.ha), now: esc(ver) })}</p>`;
        if (last && !run) body += `<p class="muted">${T('hh_run_last', { when: esc(this._snapWhen ? this._snapWhen(last.at) : new Date(last.at).toLocaleString()), ha: esc(last.ha || '?') })} ${last.failed ? P('hh_run_failed_n', last.failed) : T('hh_run_all_ok')}</p>`;
        body += btn({ kind: 'primary', act: 'hh-run', icon: 'mdi:flask-outline', text: P('hh_run_btn', withChecks.length) });
      }
      if (run) {
        const bad = run.done.filter((x) => x.failed || x.unsure);
        const sum = run.end ? (run.cancelled ? T('hh_run_cancelled', { done: run.done.length, n: run.n }) : bad.length ? P('hh_run_bad_n', bad.length) : T('hh_run_good', { n: run.n })) : '';
        body += (sum ? `<p class="${bad.length ? 'hhbad' : 'muted'}">${esc(sum)}</p>` : '')
          + bad.map((x) => row({
            key: 'run-' + x.label, cls: 'hhrow', lead: `<ha-icon icon="${x.failed ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon>`,
            title: `<b>${esc(this._fnName(x.label))}</b>`, sub: [x.failed ? P('hh_run_fn_failed', x.failed) : '', x.unsure ? P('hh_run_fn_unsure', x.unsure) : ''].filter(Boolean).join(' · '),
            actions: [{ act: 'hh-fn', icon: 'mdi:alert-circle-outline', text: T('hh_open_problems'), data: { label: x.label } }].map((b) => btn({ kind: 'text', ...b })),
          })).join('');
      }
      return section({ key: 'run', title: T('hh_run_title'), body });
    },
    // every function with saved checks, one after another in the one sandbox engine (never a second: 0.16.1); a
    // Cancel (or closing) stops after the function in hand, and what's done is kept
    async _hhRun() {
      const r = this._hh;
      if (!r || (r.run && !r.run.end)) return;
      const labels = this._data.functions.filter((l) => this._checksOf(l).length);
      const run = r.run = { i: 0, n: labels.length, label: labels[0], stop: false, done: [], end: false };
      this._hhDraw();
      for (let i = 0; i < labels.length; i++) {
        if (run.stop || this._hh !== r) break;
        Object.assign(run, { i, label: labels[i] });
        this._hhDraw();
        await this._runChecks(labels[i], null, true);
        const ps = this._checkProblems(labels[i]);
        run.done.push({ label: labels[i], failed: ps.filter((p) => p.kind === 'c_failed').length, unsure: ps.filter((p) => p.kind === 'c_unsure').length });
        if (!(await this._clock.sleep(0))) { run.stop = true; break; }
      }
      run.end = true;
      run.cancelled = run.done.length < run.n;
      if (!run.cancelled) {
        this._data.ui.healthRun = { at: Date.now(), ha: (this._hass.config && this._hass.config.version) || '', n: run.n, failed: run.done.filter((x) => x.failed).length };
        this._save();
        this._renderList();
      }
      if (this._hh === r) this._hhDraw();
    },
    _hhRunStop() {
      const r = this._hh;
      if (!r || !r.run || r.run.end) return;
      r.run.stop = true;
      this._hhDraw();
    },
    // the list's Tools button wants a look when Home Assistant has changed version since the last full check
    _hhStale() {
      const last = this._data && this._data.ui && this._data.ui.healthRun, ver = this._hass && this._hass.config && this._hass.config.version;
      return !!(last && last.ha && ver && last.ha !== ver && this._data.functions.some((l) => this._checksOf(l).length));
    },
    // ---- conflicts
    _hhConflictSec() {
      const list = this._hh.res.conflicts;
      const body = `<p class="vnote">${T('hh_conf_note')}</p>` + (list.length ? list.map((c, i) => row({
        key: 'conf-' + i, cls: 'hhrow', lead: '<ha-icon icon="mdi:call-split"></ha-icon>', title: this._conflictText(c),
        sub: esc(`${this._nameOf(c.a.who)}: ${this._hhWhere(c.a.who)} · ${this._nameOf(c.b.who)}: ${this._hhWhere(c.b.who)}`),
        actions: [btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(c.a.who) }), data: { key: c.a.who } })],
        more: this._hhMoreBtn('conf-' + i, [{ act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(c.b.who) }), data: { key: c.b.who } }], T('hh_conf_title')),
      })).join('') : this._hhNone(T('hh_conf_none')));
      return section({ key: 'conf', title: this._hhHead(T('hh_conf_title'), list.length), body });
    },
    // ---- helpers nothing uses
    _hhOrphanSec() {
      const { orphans, looked } = this._hh.res;
      const what = [P('hh_looked_logic', looked.logic), looked.helpers ? T('hh_looked_helpers') : '', T('hh_looked_groups'), looked.nodered ? T('hh_looked_nr') : '', looked.dashboards ? P('hh_looked_dash', looked.dashboards) : T('hh_looked_dash_none')].filter(Boolean).join(', ');
      const body = `<p class="vnote">${T('hh_orphan_note', { what: esc(what) })}</p>` + (orphans.length ? orphans.map((id) => row({
        key: 'orph-' + id, cls: 'hhrow', lead: '<ha-icon icon="mdi:link-variant-off"></ha-icon>', title: `<b>${esc(this._nameOf(id))}</b> <small>${esc(id)}</small>`, sub: esc(this._hhWhere(id)),
        actions: [btn({ kind: 'text', act: 'hh-settings', icon: 'mdi:cog-outline', text: T('hh_settings'), data: { key: id } })].concat(this._hhFns(id).length ? [btn({ kind: 'text', act: 'hh-go', icon: 'mdi:crosshairs-gps', text: T('prob_show'), data: { key: id, label: this._hhFns(id)[0] } })] : []),
      })).join('') : this._hhNone(T('hh_orphan_none')));
      return section({ key: 'orph', title: this._hhHead(T('hh_orphan_title'), orphans.length), body });
    },
    // ---- configuration
    _hhConfigSec() {
      const { config, broken } = this._hh.res;
      const nm = (k) => esc(this._nameOf(k));
      const rows = config.map((x) => {
        const text = x.kind === 'not_loaded' ? T('hh_cfg_not_loaded', { name: nm(x.id) }) : x.kind === 'no_id' ? T('hh_cfg_no_id', { name: nm(x.id) })
          : T('hh_cfg_same_name', { n: x.ids.length, name: nm(x.id) });
        const sub = x.kind === 'same_name' ? esc(x.ids.join(', ')) : esc(`${x.id} · ${this._hhWhere(x.id)}`);
        const acts = x.kind === 'same_name' ? [] : [btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('hh_open_ha'), data: { key: x.id } })];
        return row({ key: 'cfg-' + x.kind + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.kind === 'not_loaded' ? 'mdi:alert-circle' : 'mdi:file-cog-outline'}"></ha-icon>`, title: text, sub, actions: acts });
      }).concat(broken.map((p) => row({
        key: 'brk-' + p.kind + '-' + p.ref, cls: 'hhrow', lead: '<ha-icon icon="mdi:alert-circle"></ha-icon>', title: this._probText(p),
        sub: esc(T('hh_in_logic', { names: p.by.map((b) => this._nameOf(b)).join(', ') })),
        actions: p.by.slice(0, 1).map((k) => btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(k) }), data: { key: k } })),
        more: this._hhMoreBtn('brk-' + p.kind + '-' + p.ref, p.by.slice(1).map((k) => ({ act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(k) }), data: { key: k } })), unhtml(this._probText(p))),
      })));
      const n = config.length + broken.length;
      return section({ key: 'cfg', title: this._hhHead(T('hh_cfg_title'), n), body: `<p class="vnote">${T('hh_cfg_note')}</p>` + (n ? rows.join('') : this._hhNone(T('hh_cfg_none'))) });
    },
    // ---- runs
    _hhRunsSec() {
      const list = this._hh.res.runs, nm = (k) => esc(this._nameOf(k));
      const body = `<p class="vnote">${T('hh_runs_note')}</p>` + (list.length ? list.map((x) => {
        const text = x.kind === 'error' ? T('hh_runs_error', { name: nm(x.id), msg: esc(x.msg || T('hh_runs_no_msg')) })
          : x.kind === 'skipped' ? T('hh_runs_skipped', { name: nm(x.id), n: x.n, of: x.of }) : T('hh_runs_busy', { name: nm(x.id), n: x.n, secs: x.secs });
        return row({
          key: 'run-' + x.kind + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.kind === 'error' ? 'mdi:alert-circle' : x.kind === 'busy' ? 'mdi:speedometer' : 'mdi:skip-next-circle-outline'}"></ha-icon>`,
          title: text, sub: esc(this._hhWhere(x.id)),
          actions: [btn({ kind: 'text', act: 'hh-traces', icon: 'mdi:timeline-clock-outline', text: T('hh_traces'), data: { key: x.id } })],
        });
      }).join('') : this._hhNone(T('hh_runs_none')));
      return section({ key: 'runs', title: this._hhHead(T('hh_runs_title'), list.length), body });
    },
    // ---- actions: Home Assistant's own pages, or the function (the dialog closes first)
    _hhEdit(key, traces) {
      const n = (this._model && this._model.nodes.get(key)) || this._mkNode(key, 'outside');
      this._closeModal();
      if (!this._model) { const id = this._itemId(n); if (id) { this._goTo(`/config/${n.domain}/${traces ? 'trace' : 'edit'}/${encodeURIComponent(id)}`); return; } }
      if (traces) this._openTraces(n); else this._openItem(n, true);
    },
    _hhSettings(key) {
      this._closeModal();
      this._moreInfo(key, 'settings');
    },
    _hhGo(key, label) {
      this._closeModal();
      this._findGo(key, label);
    },
    async _hhFn(label) {
      this._closeModal();
      if (this._data.ui.current !== label) await this._open(label);
      this._openProblems();
    },
};
