import { actSummary, btn, clock, condSummary, errText, esc, helpBtn, inspKind, inspRemember, inspTabs, OUTCOME, P, section, T, tabs, tag, toList, trigSummary } from '../lib/index.js';

// how many triggers, checks or steps Overview says in words before "and N more"
const OV_FEW = 4;

export const inspectorPart = {
    /* ======================================================================================================
       part: inspector: the panel beside the board as one thing about one box (0.37.0, the rebuild's fourth phase;
       its rules are lib/inspector.js). A box's views are tabs of that box: Overview (here), Tune (ui/tune.js), History
       (ui/debug.js, narrowed to it) and Uses (Where used, ui/tools.js). Each view draws the same row of tabs under
       its head (_inspTabsHtml) and says which box and tab it is (_inspAt); a tab picked opens its view for that box
       (_inspGo). Owns _insp (PARTS): { key (the box the panel is about), last (the tab last used, by kind of box),
       seq, ov (Overview: { key, cfg (undefined while it's read, null when there is none), err }) }.
       ====================================================================================================== */
    _inspState() { return this._insp || (this._insp = { key: null, last: {}, seq: 0, ov: null }); },
    _inspTabsOf(n) { return inspTabs(n, { tune: this._canTune(n), state: !!this._hass.states[n.key] }); },
    // the row of tabs for the box a view is about, with `tab` the one showing; '' for what has the one view
    _inspTabsHtml(key, tab) {
      const n = key && this._model && this._model.nodes.get(key);
      if (!n) return '';
      const list = this._inspTabsOf(n);
      if (list.length < 2 || !list.includes(tab)) return '';
      const W = { overview: T('insp_overview'), tune: T('tune_btn'), history: T('lens_history'), uses: T('insp_uses') };
      return `<div class="itabs" data-tid="itabs">${tabs({ act: 'insp-tab', value: tab, label: T('insp_tabs_a', { name: n.name }), items: list.map((t) => [t, W[t]]) })}</div>`;
    },
    // a view saying which box and tab it is: the tabs' buttons act on that box, and the tab is the one last used on
    // its kind
    _inspAt(key, tab) {
      const S = this._inspState(), n = key && this._model && this._model.nodes.get(key);
      S.key = n ? key : null;
      if (n) S.last = inspRemember(S.last, n, tab);
    },
    // a tab picked: that view, for the same box
    _inspGo(tab) {
      const S = this._inspState(), n = S.key && this._model && this._model.nodes.get(S.key);
      if (!n || !this._inspTabsOf(n).includes(tab)) return;
      if (tab === 'overview') this._openOverview(n.key);
      else if (tab === 'tune') this._openTune(n);
      else if (tab === 'history') this._openDebug({ key: n.key, tab: inspKind(n) === 'logic' ? 'run' : 'all' });
      else if (tab === 'uses') this._openImpact(n.key);
    },

    // ---- Overview: what a box is and does, in words; read only
    async _openOverview(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('overview', { key });
      this._inspAt(key, 'overview');
      this._$.drawer.hidden = false;
      const S = this._inspState(), seq = ++S.seq, o = S.ov = { key, cfg: undefined, err: '' };
      this._ovDraw();
      this._fitLitbar();
      if (inspKind(n) !== 'logic') { o.cfg = null; return; }
      try { o.cfg = (await this._fetchConfig(key)) || null; } catch (e) { o.cfg = null; o.err = errText(e); }
      if (!this._dw.current(st) || seq !== S.seq) return;
      this._ovDraw();
    },
    // a config's triggers, checks and steps, each as a few sentences
    _ovLogic(cfg) {
      const nm = (k) => this._boxName(k), few = (xs, say) => {
        const all = toList(xs).filter((x) => x && typeof x === 'object');
        return { n: all.length, lines: all.slice(0, OV_FEW).map((x) => say(x, nm)).filter(Boolean), more: Math.max(0, all.length - OV_FEW) };
      };
      return { trig: few(cfg.triggers || cfg.trigger, trigSummary), cond: few(cfg.conditions || cfg.condition, condSummary), act: few(cfg.actions || cfg.action || cfg.sequence, actSummary) };
    },
    _ovDraw() {
      const S = this._inspState(), o = S.ov, d = this._$.drawer;
      if (!o || !this._dw.is('overview') || this._dw.state.key !== o.key) return;
      const n = this._model && this._model.nodes.get(o.key);
      if (!n) return;
      const key = n.key, kind = inspKind(n), s = this._status(n), label = this._model.label;
      const rows = [], row = (k, v) => rows.push(`<dt>${esc(k)}</dt><dd>${v}</dd>`);
      const lines = (x) => x.lines.map((l) => `<span class="ovl">${esc(l)}</span>`).join('') + (x.more ? `<span class="ovl muted">${esc(P('ov_more', x.more))}</span>` : '');
      row(T('ov_state'), `${esc(s.text)}${n.kind === 'outside' ? ' ' + tag(T('ol_outside')) : ''}`);
      if (kind === 'logic') {
        if (o.cfg === undefined) row(T('ov_does'), `<span class="muted" role="status">${T('reading_configs')}</span>`);
        else if (!o.cfg) row(T('ov_does'), `<span class="muted">${esc(o.err || T('ov_no_config'))}</span>`);
        else if (o.cfg.use_blueprint) row(T('ov_does'), esc(T('ov_blueprint', { path: (o.cfg.use_blueprint && o.cfg.use_blueprint.path) || '' })));
        else {
          const L = this._ovLogic(o.cfg);
          if (n.domain === 'automation') row(T('ov_starts'), L.trig.n ? lines(L.trig) : `<span class="muted">${T('ov_no_trig')}</span>`);
          if (L.cond.n) row(T('ov_checks'), lines(L.cond));
          row(T('ov_then'), L.act.n ? lines(L.act) : `<span class="muted">${T('ov_no_act')}</span>`);
        }
        // its newest stored run, with its trace a click away
        const r = (this._runs || []).find((x) => x.key === key);
        if (r) row(T('ov_last_run'), `${esc(OUTCOME(r).text)} · ${esc(clock(r.timestamp && r.timestamp.start))} ${btn({ kind: 'text', act: 'cause-trace', icon: 'mdi:timeline-clock-outline', text: T('cz_trace'), data: { key, rid: r.run_id } })}`);
      }
      const wired = this._conn && this._conn.get(key);
      if (wired) row(T('ov_wired'), esc(wired) + '.');
      const pins = this._tunePins(label).filter((p) => p.k === key).length;
      if (pins && this._canTune(n)) row(T('ov_pinned'), `${esc(P('ov_pins', pins))} ${btn({ kind: 'text', act: 'insp-tab', text: T('tune_btn'), data: { v: 'tune' } })}`);
      const probs = n.prob ? this._probTitle(key).split('\n').filter(Boolean) : [];
      const probBox = probs.length ? section({ key: 'ovprob', title: P('ov_probs', probs.length), body: `<ul class="ovprobs p-${esc(n.prob)}">${probs.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>${btn({ kind: 'text', act: 'problems', icon: 'mdi:alert-outline', text: T('ov_probs_open') })}` }) : '';
      this._put(d, `<div class="dhead"><span class="dtitle">${esc(n.name)}</span>${helpBtn('board#the-panel', T('insp_help'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspTabsHtml(key, 'overview')
        + `<div class="ovw"><dl class="ovkv">${rows.join('')}</dl>${probBox}</div>`);
    },
};
