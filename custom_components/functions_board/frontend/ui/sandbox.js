import { dayText, timeText, humanize, analyze, btn, condText, dialog, dialogFoot, ENTITY_RE, errText, esc, expEnts, fold, helpBtn, localAt, P, Sandbox, SBX_PRELUDE, SBX_RAW, sbxCompare, sbxDevFields, sbxDevPressable, sbxDoStep, sbxHears, sbxHistory, sbxOwn, sbxPast, sbxPressHits, sbxPressKey, sbxPyEq, sbxRewrite, T, toList, joinPart, attrOnly } from '../lib/index.js';
import { sandboxPartControls } from './sandbox/controls.js';
import { sandboxPartExplore } from './sandbox/explore.js';
import { sandboxPartFlow } from './sandbox/flow.js';
import { sandboxPartPanes } from './sandbox/panes.js';

export const sandboxPart = joinPart('sandbox', {
    /* ======================================================================================================
       part: sandbox: the sandbox and a run followed on the board (the flow, lit steps) Owns nothing of its own
       (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */

    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        // the sandbox (Phase 10): the drawer's own buttons work only while it's open
        actions: {
          'sbx-start': () => {
            // "don't show this again" is yours alone (saved with your display settings); the i in the drawer shows it again
            const skip = this._$.modal.querySelector('input[name="sbxskip"]'), whole = this._$.modal.querySelector('input[name="sbxwhole"]');
            if (skip) { if (skip.checked) this._data.ui.sbxIntro = false; else delete this._data.ui.sbxIntro; }
            // whole home changes what runs: an open sandbox starts again with it
            const was = !!this._data.ui.sbxWhole;
            if (whole) { if (whole.checked) this._data.ui.sbxWhole = true; else delete this._data.ui.sbxWhole; }
            if (skip || whole) this._save();
            if (this._sbxOn() && was !== !!this._data.ui.sbxWhole) this._ha.soft(this._sbxReset(), 'starting the sandbox again (whole home)', null);
            this._closeModal();
            if (!this._sbxOn()) this._openSandbox();
          },
          'sbx-about': () => { this._sbxIntro(); },
          // a section's header folds it away or opens it (0.13.1); what's picked in its fields stays as it was
          'sbx-sec': (el) => {
            const k = el.dataset.k, shut = new Set(this._data.ui.sbxShut || []), open = shut.has(k);
            if (open) shut.delete(k); else shut.add(k);
            if (shut.size) this._data.ui.sbxShut = [...shut]; else delete this._data.ui.sbxShut;
            this._save();
            el.setAttribute('aria-expanded', open ? 'true' : 'false');
            const b = this._$.drawer.querySelector('#sbsecb-' + k);
            if (b) b.hidden = !open;
          },
          'sbx-set': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-fire': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-run': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-mqtt': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-next': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-press': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-zw': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ha': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-hook': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-tag': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-cal': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-say': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-advby': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-jump': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-to': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-pick': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          // (0.37.0) a tab picked while the sandbox is still reading what it starts from is the one it opens on: before,
          // the click was dropped, and the tabs looked dead for as long as the start took
          'sbx-tab': (el, { a }) => { const st = this._dw.state; if (this._sbxOn()) this._sbxBox(a, el); else if (st && st.mode === 'sandbox') st.tab0 = el.dataset.tab; },
          'sbx-stepone': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-continue': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-again': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-undo': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-whatif': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-behave': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-st-set': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-st-reset': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-nact': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-history': () => { if (!this._sbxOn()) return; const s = this._$.drawer.querySelector('.sbhist'); this._ha.soft(this._sbxHistory(s ? s.value : 'night'), 'replaying from history', null); },
          'sbx-explore': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-ways': (el) => { if (this._sbxOn()) this._sbxExWays(el); },
          'sbx-ex-stop': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-show': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-more': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-shake': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-keep': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-keep-go': () => this._sbxExKeepGo(),
          'sbx-ex-rule': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-meant': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-back': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-from': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ex-one': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          // (0.39.0) from the function's Checks, with none yet: Explore finds scenarios to keep
          'chk-explore': (el) => { this._ha.quiet(this._sbxExOpen(this._goFromHere(el)), 'the sandbox says what it couldn\'t do', null); },
          'sbx-cov-run': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-vars-close': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-break': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-setv': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-pdis': (el) => { this._probDismiss(el.dataset.k, 'off'); },
          'sbx-reset': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-ans': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-setbox': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          // (0.37.0rc3) every control at once, or one thing at a time: a person's own setting
          'sbx-all': () => { if (!this._sbxOn()) return; if (this._sbxAllOn()) delete this._data.ui.sbxAll; else this._data.ui.sbxAll = true; this._save(); this._renderSbxCtl(); this._renderSbx(); const b = this._$.drawer.querySelector('[data-act="sbx-all"]'); if (b) b.focus(); },
          'sbx-view': (el) => { if (!this._sbxOn()) return; this._sbx.view = el.dataset.v === 'see' ? 'see' : 'do'; this._renderSbx(); const b = this._$.drawer.querySelector(`.sbviews [data-v="${this._sbx.view}"]`); if (b) b.focus(); },
          'sbx-ramp': () => (this._sbxOn() ? this._sbxRamp() : null),
          'sbx-redo': () => (this._sbxOn() ? this._sbxRedo(this._sbxKeptNow()) : null),
          'sbx-edit': () => { if (this._sbxOn()) this._openFnTune(); },
          'lit-sbx': () => this._sbxFromRun(),
          'sbx-runbox': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
          'sbx-firebox': (el, { a }) => { if (this._sbxOn()) this._sbxBox(a, el); },
        },
        change: (t) => { if (t.name === 'exkeep' || t.name === 'exkx') { this._sbxExKeepPick(t); return true; } return this._sbxChange(t); },
        // (0.39.0b10) Explore, to come back to: what it found is there again (_sbxExBack)
        places: { explore: { mode: 'sandbox', open: () => this._sbxExOpen() } },
        input: (t) => { if (t.classList && t.classList.contains('sbentf')) { this._sbxFind(t.value); return true; } return false; },
        leave: { sandbox: () => { this._sbxEnd(); this._testCondsSoon(0); } },
      };
    },
    _sbxOn() { return !!(this._sbx && this._sbx.eng && this._dw.state && this._dw.state.mode === 'sandbox'); },
    // every time it opens: what the sandbox is, and what it can't show, under a fold (0.39.0b8: said once, and short)
    _sbxIntro() {
      const m = this._$.modal, li = (xs) => xs.map((x) => `<li>${x}</li>`).join(''), open = this._sbxOn();
      m.hidden = false;
      m.innerHTML = dialog({ help: 'sandbox#what-it-is-and-what-it-isnt',
        cls: 'sbxdlg', icon: 'mdi:flask-outline', title: T('sbxi_title'), lead: T('sbxi_lead'),
        body: `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('sbxi_bottom')}</span></div>`
          + fold({ title: T('sbxi_limits_h'), body: `<ol class="sbxl">${li([T('sbxi_l_board'), T('sbxi_l_devices'), T('sbxi_l_calls'), T('sbxi_l_triggers'), T('sbxi_l_ask'), T('sbxi_l_tpl'), T('sbxi_l_nodered'), T('sbxi_l_copy'), T('sbxi_l_time')])}</ol>` })
          + `<label class="chk"><input type="checkbox" name="sbxwhole"${this._data.ui.sbxWhole ? ' checked' : ''}>${T('sbxi_whole')}</label>`
          + `<label class="chk"><input type="checkbox" name="sbxskip"${this._data.ui.sbxIntro === false ? ' checked' : ''}>${T('sbxi_skip')}</label>`,
        // already open: the dialog is to read again, and its button keeps the ticks
        foot: dialogFoot({ cancel: open ? false : 'cancel', primary: { act: 'sbx-start', text: open ? T('close') : T('sbxi_go') } }),
      });
      const b = m.querySelector('[data-act="sbx-start"]');
      if (b) b.focus();
    },
    async _openSandbox(opt = {}) {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      this._capture = null;
      // tune: on what is changed in Edit, which keeps it (0.24.0). from: the place it was opened from, for its ←
      this._goFrom(opt.from, 'sandbox');
      const dw = this._dw.open('sandbox', opt.tune ? { tune: opt.tune } : opt.studio ? { studio: true } : {});
      this._clearLit(true);
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtw"><span class="dtitle">${T('sbx_title', { fnName: esc(this._fnName(label) + (this._ver ? ' · ' + this._ver.name : '')) })}</span><span class="sbclock"></span></span>${btn({ kind: 'icon', act: 'sbx-about', icon: 'mdi:information-outline', label: T('sbx_about_t') })}${btn({ kind: 'icon', act: 'sbx-reset', icon: 'mdi:restore', label: T('sbx_reset_t') })}${helpBtn('sandbox', T('sbx_button'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('sbx_close_t') })}</div><div class="ibarh"></div><div class="sbcmp" hidden></div><div class="dbg sbx"><div class="sbviews" role="tablist" aria-label="${T('sbx_views')}"><button role="tab" data-act="sbx-view" data-v="do" aria-selected="true">${T('sbx_view_do')}</button><button role="tab" data-act="sbx-view" data-v="see" aria-selected="false">${T('sbx_view_see')}</button></div><div class="sbask"></div><div class="sbctl"></div><div class="sbrec"></div><div class="sbdue"></div><div class="sbtabs" role="tablist" aria-label="${T('sbx_tabs')}"><button role="tab" data-act="sbx-tab" data-tab="tl" aria-selected="true">${T('sbx_tab_tl')}</button><button role="tab" data-act="sbx-tab" data-tab="st" aria-selected="false">${T('sbx_tab_st')}</button><button role="tab" data-act="sbx-tab" data-tab="ex" aria-selected="false">${T('sbx_tab_ex')}</button><button role="tab" data-act="sbx-tab" data-tab="cov" aria-selected="false">${T('sbx_tab_cov')}</button><button role="tab" data-act="sbx-tab" data-tab="chk" aria-selected="false">${T('insp_checks')}<span class="fbn" hidden></span></button></div><div class="sbhp" hidden></div><div class="dtl sbtl" role="tabpanel"><div class="muted pad">${T('reading_configs')}</div></div><div class="dtl sbpane sbst" role="tabpanel" hidden></div><div class="dtl sbpane sbex" role="tabpanel" hidden></div><div class="dtl sbpane sbcov" role="tabpanel" hidden></div><div class="dtl sbpane sbchk fchk" role="tabpanel" hidden></div></div>`);
      this._$.board.classList.add('sbx');
      this._$.sbxpill.hidden = false;
      this._fitLitbar();
      await this._sbxNew(label, opt.check, opt.extra, dw);
      if (this._dw.state !== dw || !this._sbxOn()) return;
      this._renderSbxCtl();
      this._renderChecks();
      this._renderSbx();
      this._refreshStates();
      this._renderNodebar();
      this._renderLegend();
      // (rc21) the live "passes right now" marks go as the sandbox starts, not at the arrows' next redraw: until
      // then they stood on the sandbox's board, saying of the real home what the sandbox's own states may not
      this._testConds();
    },
    // extra (0.11.3): a script not saved yet (a builder's, tried), or one in place of its saved config; or a list of them,
    // with helpers' settings as states (0.24.0: a function's pinned values, tried together). dw: the drawer it's
    // for; closed (or opened again) while it reads, it makes nothing (0.16.2: one opened again before the first had read
    // everything could end up with the first one's engine)
    async _sbxNew(label, check, extra, dw = this._dw.state) {
      const m = this._model;
      const ids = [...m.nodes.keys()].filter((k) => /^(automation|script)\./.test(k));
      const cfgs = await Promise.all(ids.map((k) => this._fetchConfig(k)));
      const extras = (Array.isArray(extra) ? extra : [extra]).filter((x) => x && x.id);
      extras.forEach((x) => { if (!x.cfg) return; const i = ids.indexOf(x.id); if (i < 0) { ids.push(x.id); cfgs.push(x.cfg); } else cfgs[i] = x.cfg; });
      // whole home: the automations outside the function that its changes reach run too (a check that had some
      // replays them as well)
      const outside = new Set(check ? (check.items || []).filter((k) => /^(automation|script)\./.test(k) && !ids.includes(k)) : []);
      if (this._data.ui.sbxWhole && !check) (await this._sbxReach(ids, cfgs)).forEach((k) => outside.add(k));
      const more = [...outside], moreCfgs = await Promise.all(more.map((k) => this._fetchConfig(k)));
      more.forEach((k, i) => { if (moreCfgs[i]) { ids.push(k); cfgs.push(moreCfgs[i]); } });
      const g = { label, asks: [], tplN: 0, pre: check ? check.answers.slice() : [], outside, extra: extra || null };
      // what you do from here, so the run can be kept as a check: the states it starts from, the clock, the steps
      const now = check ? check.at : Date.now(), states = Object.assign({}, this._hass.states);
      extras.forEach((x) => {
        if (x.cfg && !states[x.id]) states[x.id] = { entity_id: x.id, state: 'off', attributes: { friendly_name: x.cfg.alias || x.id, mode: x.cfg.mode || 'single' }, last_changed: new Date(now).toISOString(), last_updated: new Date(now).toISOString(), context: {} };
        if (x.state) states[x.id] = x.state;
      });
      // (0.37.0rc3) a saved version's sandbox starts with its automations on and off as the version has them
      const verOff = [];
      if (this._ver && !check) Object.entries((this._ver.snap && this._ver.snap.items) || {}).forEach(([k, it]) => {
        if (!it || it.dom !== 'automation' || typeof it.on !== 'boolean' || !states[k] || !(states[k].state === 'on' || states[k].state === 'off')) return;
        if ((states[k].state === 'on') !== it.on) states[k] = Object.assign({}, states[k], { state: it.on ? 'on' : 'off' });
        if (!it.on) verOff.push(k);
      });
      // (0.37.2, N43) as captured: attributes and all (none captured: none, as a saved check is replayed), at the
      // check's own time; nothing of the home now is mixed in (its attributes, its times, its context)
      if (check) {
        const when = new Date(check.at || now).toISOString();
        Object.entries(check.start).forEach(([k, v]) => { const was = states[k] || {}; states[k] = { entity_id: was.entity_id || k, state: v.state, attributes: v.attributes || {}, last_changed: v.last_changed || when, last_updated: v.last_updated || v.last_changed || when }; });
      }
      g.rec = { at: now, start: this._checkStart(states), items: ids.slice(), steps: [], answers: [] };
      const resolve = (ref) => {
        if (ref.startsWith('device:')) return this._ents.filter((e) => e.device_id === ref.slice(7)).map((e) => e.entity_id);
        const t = this._tgt.get(ref);
        return t ? t.entities : [];
      };
      // the engine's settings, kept: rewinding makes a new one from the same start, and so does the explorer (0.11.2)
      // the helpers that follow what they read: their rules, asked now if the board let go of them (a config changed)
      const derived = await this._followRules(label, ids.map((id, i) => [id, cfgs[i]]), (check ? Object.keys(check.start).concat((check.expect || []).flatMap(expEnts)) : []).concat(this._fnRules(label).flatMap(expEnts)), states);
      extras.forEach((x) => { if (x.derived) derived[x.id] = x.derived; });
      // the triggers of the function's devices (0.13.0): every one the Press row can offer, and MQTT ones' topics
      const dt = await this._devTrigs(this._sbxDevIds(cfgs));
      g.devPress = dt.press;
      // and the values of its Z-Wave devices (0.13.0)
      const zw = await this._zwFor(this._zwDevIds(cfgs, this._sbxDevIds(cfgs)));
      if (!dw || this._dw.state !== dw || dw.mode !== 'sandbox') return;
      const wholeNote = (outside.size ? [P('sbx_whole_n', outside.size, { list: [...outside].map((k) => this._boxName(k)).join(', ') })] : [])
        .concat(verOff.length ? [P('sbx_ver_off', verOff.length, { list: verOff.map((k) => this._boxName(k)).join(', ') })] : []);
      g.opts = {
        states, items: ids.map((id, i) => ({ id, cfg: cfgs[i], outside: outside.has(id) })), now, tz: this._hass.config && this._hass.config.time_zone, haVersion: this._hass.config && this._hass.config.version, notes: wholeNote,
        tpl: (t, v, e, o) => this._sbxTpl(t, v, e, o), ask: (q) => this._sbxAsk(q), resolve, fetch: (id) => this._fetchConfig(id),
        name: (id) => this._boxName(id), condText: (c) => condText(c, ...this._condWords()), onLog: () => this._sbxLogged(),
        entityOf: (x) => this._entOfReg(x), scene: (id) => this._sceneCfg(id), actText: (a) => this._actText(a),
        onPause: () => this._renderSbx(),
        derived, devMqtt: dt.mqtt, pressMore: (t) => this._pressMore(t), zwave: zw, devOf: (e) => this._devOfEnt(e),
      };
      g.eng = new Sandbox(g.opts);
      g.tab = (dw && dw.tab0) || 'tl';
      if (dw && dw.tab0) { g.view = 'see'; delete dw.tab0; }
      if (check) { g.split = true; g.view = 'see'; }
      this._sbx = g;
      await g.eng.start();
    },
    // an action in a few words, for step-through and coverage
    _actText(a) {
      if (!a || typeof a !== 'object') return '';
      const svc = typeof a.action === 'string' ? a.action : typeof a.service === 'string' ? a.service : null;
      const tg = a.target || {}, who = toList(tg.entity_id || a.entity_id).concat(toList(tg.area_id), toList(tg.device_id).map((d) => 'device:' + d)).map((x) => this._boxName(String(x))).join(', ');
      if (svc) return who ? `${svc} → ${who}` : svc;
      if (a.delay !== undefined) return T('sbx_a_delay');
      if (a.wait_template !== undefined || a.wait_for_trigger !== undefined) return T('sbx_a_wait');
      if (a.choose !== undefined) return T('sbx_a_choose');
      if (a.if !== undefined) return T('sbx_a_if');
      if (a.repeat) return T('sbx_a_repeat');
      if (a.parallel !== undefined) return T('sbx_a_parallel');
      if (a.variables) return T('sbx_a_vars');
      if (a.event !== undefined) return T('sbx_fires', { type: String(a.event) });
      if (a.scene !== undefined) return 'scene.turn_on → ' + this._boxName(String(a.scene));
      if (a.stop !== undefined) return T('sbx_a_stop');
      return Object.keys(a)[0] || '';
    },
    // the entity id for an entity registry id (a device trigger, condition or action made in the editor keeps those)
    _entOfReg(x) {
      const e = this._ents.find((y) => y.id === x);
      return e ? e.entity_id : null;
    },
    // a scene's config (what it sets), for one made in the editor; one in YAML has none to read
    async _sceneCfg(id) {
      const st = this._hass.states[id], sid = st && st.attributes && st.attributes.id;
      if (sid == null) return null;
      return this._api('GET', `config/scene/config/${encodeURIComponent(sid)}`, null, { optional: 'a scene set up in YAML has no config to read', fallback: null });
    },
    _sbxEnd() {
      const g = this._sbx;
      // closed while it was still reading: nothing ran yet, but the board wears the sandbox's mark (0.16.2: it stayed)
      if (!g) { this._$.board.classList.remove('sbx'); this._$.sbxpill.hidden = true; return; }
      this._sbxKeep();
      g.ended = true;
      g.asks.forEach((a) => a.res(false));
      g.asks = [];
      if (g.eng) { g.eng.stopAll(); g.eng.resumeAll(); }
      g.speed = 0; g.exStop = true;
      this._clock.cancel('sbxplay');
      this._sbx = null;
      this._$.board.classList.remove('sbx');
      this._$.sbxpill.hidden = true;
      this._clearLit(true);
      // (what its last flow lit on the board goes with it: the boxes stayed lit after the sandbox was closed)
      this._applyFocus();
      this._refreshStates();
      this._renderNodebar();
      this._renderLegend();
    },
    // whole home (0.11.2): the automations outside the function that what it touches reaches, and those theirs reach in
    // turn (at most 200). What it touches is everything its automations and scripts read or change (what you'd set in
    // the sandbox, and what they set); one outside is reached when a trigger of it is on such an entity (an area's, a
    // device's) or on an event fired, and then what it changes reaches further. Only automations that are loaded (have
    // a state: not disabled) are looked at.
    async _sbxReach(ids, cfgs) {
      const ents = (ref) => (ref.startsWith('event:') ? [ref] : this._refEnts(ref));
      const known = (x) => this._known(x);
      const refs = (cfg, id, role) => { const out = new Set(); analyze(cfg, id.startsWith('script.'), known).refs.filter((r) => r.role === role).forEach((r) => ents(r.ref).forEach((x) => out.add(x))); return out; };
      const mine = new Set(ids), reached = new Set();
      ids.forEach((id, i) => { if (cfgs[i]) ['trigger', 'condition', 'action'].forEach((role) => refs(cfgs[i], id, role).forEach((x) => reached.add(x))); });
      const cands = Object.keys(this._hass.states).filter((k) => k.startsWith('automation.') && !mine.has(k)).sort();
      const cfgOf = new Map(), got = await Promise.all(cands.map((k) => this._fetchConfig(k)));
      cands.forEach((k, i) => { if (got[i]) cfgOf.set(k, got[i]); });
      const out = [], left = new Set(cfgOf.keys());
      for (let grew = true; grew && out.length < 200;) {
        grew = false;
        for (const k of [...left]) {
          if (out.length >= 200) break;
          if (![...refs(cfgOf.get(k), k, 'trigger')].some((x) => reached.has(x))) continue;
          out.push(k); left.delete(k); grew = true;
          refs(cfgOf.get(k), k, 'action').forEach((x) => reached.add(x));
        }
      }
      return out;
    },
    // a notification's buttons (0.11.2): every button the function's automations and scripts would put on one (not
    // one whose id is a template), by its title; pressed in the sandbox, the phone's answer is fired. First (0.11.3)
    // the buttons of the notifications sent in this sandbox, newest first, ids rendered (each run's own)
    _sbxButtons() {
      const g = this._sbx, out = new Map(), known = (x) => this._known(x);
      g.eng.log.slice().reverse().forEach((e) => {
        const acts = e.kind === 'call' && /^notify\./.test(e.svc || '') && e.data && e.data.data && Array.isArray(e.data.data.actions) ? e.data.data.actions : [];
        acts.forEach((x) => { if (x && typeof x.action === 'string' && x.action && x.action !== 'URI' && !out.has(x.action)) out.set(x.action, String(x.title || x.action)); });
      });
      g.opts.items.forEach((it) => {
        if (!it.cfg) return;
        analyze(it.cfg, it.id.startsWith('script.'), known).refs.forEach((r) => { if (r.role === 'action' && r.ref.startsWith('nact:') && !out.has(r.ref.slice(5))) out.set(r.ref.slice(5), r.title || r.ref.slice(5)); });
      });
      return [...out].map(([action, title]) => ({ action, title }));
    },
    // ---- a device's own triggers (0.13.0) ----
    // the devices whose triggers the Press row offers: the device boxes on the board, the devices of its entities, and
    // those the automations' device triggers name (at most 60)
    _sbxDevIds(cfgs) {
      const out = new Set();
      [...this._model.nodes.keys()].forEach((k) => {
        if (k.startsWith('device:')) out.add(k.slice(7));
        else if (!k.includes(':')) { const e = this._entMap.get(k); if (e && e.device_id) out.add(e.device_id); }
      });
      this._devIdsIn(cfgs).forEach((d) => out.add(d));
      return [...out].filter((d) => this._devMap.has(d)).slice(0, 60);
    },
    // the devices named by the device triggers in these configs (mqtt: only MQTT ones)
    _devIdsIn(cfgs, mqtt) {
      const out = new Set();
      const walk = (x) => {
        if (Array.isArray(x)) { x.forEach(walk); return; }
        if (!x || typeof x !== 'object') return;
        if ((x.trigger || x.platform) === 'device' && typeof x.device_id === 'string' && (!mqtt || x.domain === 'mqtt')) out.add(x.device_id);
        Object.values(x).forEach(walk);
      };
      walk(cfgs);
      return [...out];
    },
    // what these devices' triggers offer: press, [{ key, t, fields, dev }] (with no entity, as sbxDevPressable),
    // and mqtt, the MQTT ones' topics and payloads. onlyMqtt: just those, asked only of devices with MQTT triggers
    async _devTrigs(ids, onlyMqtt) {
      const press = [], mqtt = [];
      const held = await Promise.all(ids.map((id) => this._ha.quiet(this._store.asOfNow('dtrig:' + id, 3e5), 'each call it makes reports its own failure', null)));
      held.forEach((h, i) => {
        if (!h) return;
        mqtt.push(...h.mqtt);
        if (onlyMqtt) return;
        h.trigs.forEach((x) => press.push({ key: sbxPressKey(x.t), t: x.t, fields: x.fields, dev: ids[i] }));
      });
      return { press, mqtt };
    },
    // one device's triggers, as Home Assistant lists them for its automation editor, with the choices each offers
    // (its capabilities) and, for an MQTT device, each trigger's topic and payload (its discovery config, from the
    // device's MQTT debug info). Kept in the store as 'dtrig:<device>' (five minutes; a device registry change makes
    // it stale)
    async _readDevTrig(id) {
      const list = await this._ws({ type: 'device_automation/trigger/list', device_id: id }, { optional: 'a device whose integration lists no triggers, or one just removed', fallback: [] });
      const own = toList(list).filter((t) => t && typeof t === 'object' && t.entity_id == null && t.device_id === id);
      const caps = await Promise.all(own.map((t) => this._ws({ type: 'device_automation/trigger/capabilities', trigger: t }, { optional: 'an integration that has no settings to offer for its trigger', fallback: {} })));
      const trigs = own.map((t, i) => ({ t, caps: caps[i] })).filter((x) => sbxDevPressable(x.t, x.caps)).map((x) => ({ t: x.t, fields: sbxDevFields(x.caps) }));
      let mqtt = [];
      if (own.some((t) => t.domain === 'mqtt')) {
        const info = await this._ws({ type: 'mqtt/device/debug_info', device_id: id }, { optional: 'MQTT not loaded, or the device just removed', fallback: null });
        mqtt = toList(info && info.triggers).map((x) => {
          const p = (x && x.discovery_data && x.discovery_data.payload) || {};
          return { device_id: id, type: p.type, subtype: p.subtype, discovery_id: Array.isArray(x.trigger_key) ? x.trigger_key[1] : null, topic: typeof p.topic === 'string' ? p.topic : null, payload: p.payload != null ? String(p.payload) : null, value_template: typeof p.value_template === 'string' ? p.value_template : null };
        }).filter((d) => d.topic && d.type != null && d.subtype != null);
      }
      return { trigs, mqtt };
    },
    // ---- Z-Wave values (0.13.0) ----
    // the Z-Wave devices among these, and those the configs' Z-Wave triggers name (a value updated's devices and
    // entities, a Z-Wave event's device)
    _zwDevIds(cfgs, more) {
      const out = new Set(more || []);
      const walk = (x) => {
        if (Array.isArray(x)) { x.forEach(walk); return; }
        if (!x || typeof x !== 'object') return;
        const p = x.trigger || x.platform;
        if (p === 'zwave_js.value_updated') { toList(x.device_id).forEach((d) => out.add(String(d))); toList(x.entity_id).forEach((e) => { const d = this._devOfEnt(String(e)); if (d) out.add(d); }); }
        if (p === 'device' && x.domain === 'zwave_js' && typeof x.device_id === 'string') out.add(x.device_id);
        if (p === 'event' && /^zwave_js_/.test(String(x.event_type)) && x.event_data && typeof x.event_data.device_id === 'string') out.add(x.event_data.device_id);
        Object.values(x).forEach(walk);
      };
      walk(cfgs);
      return [...out].filter((d) => { const dev = this._devMap.get(d); return dev && (dev.identifiers || []).some((i) => i[0] === 'zwave_js'); }).slice(0, 60);
    },
    _devOfEnt(e) { const x = this._entMap.get(e) || this._entMap.get(this._regIdMap.get(e)); return x ? x.device_id || null : null; },
    async _zwFor(ids) {
      if (this._storeMode !== 'shared' || !ids.length) return {};
      const got = await Promise.all(ids.map((id) => this._ha.quiet(this._store.asOfNow('zw:' + id, 6e4), 'each call it makes reports its own failure', null)));
      return Object.fromEntries(ids.map((id, i) => [id, got[i]]).filter(([, v]) => v && Array.isArray(v.values)));
    },
    // a Z-Wave device's values (functions_board/zwave_values), kept in the store as 'zw:<device>' for a minute
    _readZw(id) { return this._ws({ type: 'functions_board/zwave_values', device_id: id }, { optional: 'an integration before 0.13 has no such command', fallback: null }); },
    // the Z-Wave row's values: those the automations listen for first, then each device's others
    _sbxZwList() {
      const g = this._sbx, eng = g.eng, used = new Map(((g.ins && g.ins.zwave) || []).map((x) => [x.dev + '|' + x.id, x.name])), out = [];
      eng.zw.forEach((z, dev) => z.byId.forEach((v, id) => {
        const k = dev + '|' + id;
        if (!used.has(k) && (v.readable === false || v.cc === 112)) return;
        out.push({ k, dev, v, used: used.has(k), l: `${eng._zwName(dev, v)} · ${v.cc_name}` });
      }));
      return out.sort((a, b) => (b.used - a.used) || a.l.localeCompare(b.l));
    },
    // what the value picked can report: its states, true or false, or what it is now and its range; Other… for any
    _sbxZwVals() {
      const g = this._sbx, sel = this._$.drawer.querySelector('.sbzw');
      if (!g || !sel) return;
      const i = sel.value.indexOf('|'), z = g.eng.zw.get(sel.value.slice(0, i)), v = z && z.byId.get(sel.value.slice(i + 1));
      if (!v) return;
      const cur = g.eng.zwv.has(sel.value) ? g.eng.zwv.get(sel.value) : v.value, opts = [];
      const put = (raw, l) => { if (raw != null && !opts.some((o) => o.v === JSON.stringify(raw))) opts.push({ v: JSON.stringify(raw), l }); };
      (v.states || []).forEach(([raw, l]) => put(raw, sbxPyEq(raw, cur) ? T('sbx_state_now', { state: l }) : l));
      if (v.type === 'boolean') { put(true, 'true'); put(false, 'false'); }
      put(cur, T('sbx_state_now', { state: String(cur) }));
      [v.min, v.max].forEach((x) => put(x, String(x)));
      const first = opts.find((o) => o.v !== JSON.stringify(cur));
      if (first) first.pick = true;
      this._sbxOpts('sbzwv', opts, 'pick');
    },
    // a device trigger's choices, as the device's list names them (a scene button's KeyHeldDown), for its name
    _pressMore(t) {
      if (!t || typeof t.device_id !== 'string') return '';
      const h = this._store.get('dtrig:' + t.device_id), x = h && h.trigs.find((y) => sbxPressHits(Object.assign({ trigger: 'device' }, y.t), t));
      if (!x) return '';
      return x.fields.filter((f) => t[f.name] != null).map((f) => { const o = f.options.find((y) => String(y[0]) === String(t[f.name])); return o ? o[1] : String(t[f.name]); }).join(' · ');
    },
    // the choices of the trigger picked on the Press row, one dropdown each
    _sbxPressFields() {
      const d = this._$.drawer, sel = d.querySelector('.sbpress'), box = d.querySelector('.sbpressx'), g = this._sbx;
      if (!sel || !box || !g) return;
      const x = (g.devPress || []).find((y) => y.key === sel.value), fields = x ? x.fields : [];
      box.innerHTML = fields.map((f) => `<select class="sbpf" data-f="${esc(f.name)}" aria-label="${esc(T('sbx_press_field', { name: f.name }))}">${f.options.map(([v, l]) => `<option value="${esc(String(v))}">${esc(l)}</option>`).join('')}</select>`).join('');
      box.hidden = !fields.length;
    },
    // the event a phone fires for a button: the companion apps' mobile_app_notification_action, or the old iOS one if
    // that's what the function listens to
    _sbxNotifyEvent() {
      const txt = JSON.stringify(this._sbx.opts.items.map((x) => x.cfg));
      return txt.includes('ios.notification_action_fired') && !txt.includes('mobile_app_notification_action') ? ['ios.notification_action_fired', 'actionName'] : ['mobile_app_notification_action', 'action'];
    },
    // the entities a reference stands for: itself, a device's, an area's, floor's or label's (none for anything else)
    _refEnts(ref) {
      if (ref.startsWith('device:')) return this._ents.filter((e) => e.device_id === ref.slice(7)).map((e) => e.entity_id);
      if (/^(area|floor|label):/.test(ref)) return (this._tgt.get(ref) || {}).entities || [];
      return ref.includes(':') ? [] : [ref];
    },
    // ---- replay from history (0.11.2): the sandbox starts from the home's states at the start of a period and is
    // given the real changes of what the function reads, in order, with the clock; then what it changed only itself,
    // and when its automations ran, are put beside what really happened (sbxHistory, sbxCompare)
    _sbxPeriod(kind) {
      const now = Date.now(), H = 3600e3, tz = this._hass.config && this._hass.config.time_zone;
      if (kind === 'night') {
        let to = localAt(now, [8, 0], tz);
        if (to > now) to = localAt(now - 24 * H, [8, 0], tz);
        return { from: localAt(to - 12 * H, [18, 0], tz), to };
      }
      return { from: now - (kind === 'h6' ? 6 : kind === 'h12' ? 12 : 24) * H, to: now };
    },
    async _sbxHistory(kind, period) {
      const g = this._sbx;
      if (!g || g.busy || this._ver) return;
      const { from, to } = period || this._sbxPeriod(kind), H = this._sbxHistOf(g.opts.items), { inputs, outputs, autos, capped } = H;
      g.busy = true;
      this._renderSbx();
      let hist;
      let past;
      const hears = sbxHears(g.opts.items);
      try { [hist, past] = await Promise.all([H.read(from, to), this._sbxPastOf(hears, from, to)]); }
      catch (e) { g.busy = false; this._renderSbx(); this._toast(T('sbx_hist_none')); return; }
      g.busy = false;
      if (this._sbx !== g) return;
      const pe = sbxPast(past, hears, g.opts.items), h = sbxHistory(hist, { inputs, outputs, autos, from, to, events: pe.events, starts: pe.starts, short: this._sbxPastEnd(past) });
      // from the home as it was then, the same automations (and outside ones, whole home), the real changes in order
      const dw = this._dw.state;
      await this._sbxNew(g.label, { at: from, start: h.start, answers: [], items: g.opts.items.map((x) => x.id) }, g.extra, dw);
      const g2 = this._sbx;
      if (!g2 || g2 === g || this._dw.state !== dw) return;
      this._renderSbxCtl();
      const taken = new Set();
      await this._sbxDo(async (e) => { for (const st of h.steps) { if (sbxOwn(e, st, taken)) continue; this._sbxRec(st); await sbxDoStep(e, st); } }, true);
      if (this._sbx !== g2) return;
      g2.hist = { kind, from, to, n: h.n, cut: h.cut, until: h.until, inputs: inputs.length, known: h.known, cover: h.cover, startsOf: h.startsOf, since: (past && past.heard && past.heard.since) || {}, past: pe.unknown, starts: pe.starts.length, capped, cmp: sbxCompare(h, g2.eng.log) };
      g2.tab = 'tl';
      this._renderSbxCtl();
      this._renderSbx();
    },
    // what history a set of automations and scripts goes by: { inputs: what they read, outputs: what they only change,
    // autos, capped, read(from, to) → Home Assistant's history of all of it }. more: these read too (what a rule is about)
    // (0.39.0) what isn't a state, as the recorder has it (the integration reads it: pastevents.py), or null when nobody could
    // ask. hears: sbxHears
    // (0.39.0b11) as many as the integration answers for at once are asked at a time: none is left out without a word
    async _sbxPastOf(hears, from, to) {
      const all = { events: [], starts: [], until: null, left_out: [], heard: { items: [], since: {} }, from: from / 1000 };
      if (!hears.types.length && !hears.ask.length) return all;
      if (this._storeMode !== 'shared') return null;
      for (let i = 0; i * 100 < hears.types.length || i * 500 < hears.ask.length; i++) {
        const r = await this._ws({ type: 'functions_board/past_events', start: from / 1000, end: to / 1000, event_types: hears.types.slice(i * 100, i * 100 + 100), automations: hears.ask.slice(i * 500, i * 500 + 500) },
          { optional: 'without them the replay has states only, and says so', fallback: null });
        if (!r) return null;
        const h = r.heard || { items: [], since: {} };
        all.events.push(...r.events); all.starts.push(...r.starts); all.left_out.push(...r.left_out.filter((x) => !all.left_out.includes(x))); all.heard.items.push(...h.items); Object.assign(all.heard.since, h.since);
        if (r.until != null) all.until = Math.min(all.until == null ? Infinity : all.until, r.until);
      }
      [all.events, all.starts].forEach((l) => l.sort((a, b) => a.t - b.t));
      return all;
    },
    // up to when all of it was read (ms), where there was more than could be; null: to the end. The integration's own word
    // (pastevents.py): what is there says nothing of where it stops
    _sbxPastEnd(past) { return past && past.until != null ? Math.floor(past.until * 1000) : null; },
    // what the replay can't say of what isn't a state, in words. x: { id, why } (sbxPast)
    _sbxPastSays(x) {
      const name = esc(/^automation\.|^script\./.test(x.id) ? this._boxName(x.id) : x.id);
      return { unread: () => T('past_unread', { name }), left: () => T('past_left', { name }), loose: () => T('past_loose', { name }), big: () => T('past_big', { name }), carried: () => T('past_carried', { name }), which: () => T('past_which', { name }), method: () => T('past_method', { name }), stopped: () => T('past_stopped', { name }) }[x.why]();
    },
    _sbxHistOf(items, more = []) {
      const known = (x) => this._known(x), reads = new Set(more), writes = new Set();
      items.forEach((it) => {
        if (!it.cfg) return;
        analyze(it.cfg, it.id.startsWith('script.'), known).refs.forEach((r) => {
          const set = r.role === 'trigger' || r.role === 'condition' ? reads : r.role === 'action' ? writes : null;
          if (set) this._refEnts(r.ref).forEach((x) => set.add(x));
        });
      });
      const have = (k) => !!this._hass.states[k] && !/^(automation|script)\./.test(k);
      const ins = [...reads].filter(have), outs = [...writes].filter((k) => have(k) && !reads.has(k)), inputs = ins.slice(0, 300), outputs = outs.slice(0, 300);
      const autos = [...new Set(items.filter((x) => x.id.startsWith('automation.') && !x.outside).map((x) => x.id))];
      // (0.37.2, N11, N43) with their attributes, outputs too: what the replay starts from is the state as it was
      const ask = (ids, from, to) => (ids.length ? this._ws({ type: 'history/history_during_period', start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString(), entity_ids: ids,
        include_start_time_state: true, significant_changes_only: false, minimal_response: false, no_attributes: false }) : Promise.resolve({}));
      return { inputs, outputs, writes, autos, capped: ins.length > 300 || outs.length > 300,
        read: async (from, to) => { const [a, b] = await Promise.all([ask(inputs.concat(autos), from, to), ask(outputs, from, to)]); return Object.assign({}, a, b); } };
    },
    // (0.39.0b11) under a fold, what the record has of each thing the replay went by: from when, how many changes; and of each
    // automation how many of its starts were only known to have been, and from when what sets it off is kept. h: { from, cover,
    // startsOf, since }; for the sandbox's own replay and for Compare's
    _sbxCovFold(h) {
      const o = { tz: this._hass.config && this._hass.config.time_zone }, t = (ms) => esc(`${dayText(ms, Object.assign({ weekday: true }, o))}, ${timeText(ms, Object.assign({ secs: 'if' }, o))}`), li = (id, w) => `<li data-key="${esc(id)}"><b title="${esc(id)}">${esc(this._boxName(id))}</b>: ${w}</li>`, ORDER = ['none', 'late', 'yes'];
      const ins = (h.cover || []).filter((x) => x.id !== 'sun.sun').sort((a, b) => ORDER.indexOf(a.known) - ORDER.indexOf(b.known) || this._boxName(a.id).localeCompare(this._boxName(b.id)));
      const n = (x) => (x.n ? P('sbx_rec_n', x.n) : T('sbx_rec_0')), late = Object.entries(h.since || {}).filter(([, s]) => s * 1000 > h.from), autos = [...new Set((h.startsOf || []).map((x) => x.id).concat(late.map(([id]) => id)))];
      const of = (id) => { const s = (h.startsOf || []).find((x) => x.id === id), l = late.find(([k]) => k === id); return [s ? P('sbx_rec_starts', s.n) : '', l ? T('sbx_rec_since', { t: t(l[1] * 1000) }) : ''].filter(Boolean).join(' '); };
      return ins.length || autos.length ? fold({ key: 'hist-cover', title: T('sbx_rec_h'), body: `<ul class="sbxcov">${ins.map((x) => li(x.id, x.known === 'none' ? T('sbx_rec_none') : x.known === 'late' ? T('sbx_rec_late', { t: t(x.first), what: n(x) }) : n(x))).join('')}${autos.map((id) => li(id, of(id))).join('')}</ul>` }) : '';
    },
    // how the replay compares, over the timeline
    _sbxHistPane() {
      const g = this._sbx, H = g && g.hist;
      if (!H) return '';
      const t = (ms) => esc(this._sbxWhen(ms, true)), nm = (k) => esc(this._boxName(k));
      const diff = H.cmp.filter((x) => x.same === false), same = H.cmp.filter((x) => x.same && (x.real.length || x.here.length)), unrec = H.cmp.filter((x) => x.same === null && x.recorded !== 'partly');
      // (0.37.1, a third review: 26) recorded only from later on and agreeing so far: not "the same", said apart
      const partly = H.cmp.filter((x) => x.recorded === 'partly');
      // (0.37.2, N44, N10, N12) what it went on: what wasn't recorded, what was recorded only from later on, and that
      // it ran on the automations as they are now
      const known = H.known || {}, late = Object.keys(known).filter((k) => known[k] === 'late'), gone = Object.keys(known).filter((k) => known[k] === 'none');
      const names = (ks) => ks.slice(0, 4).map(nm).join(', ') + (ks.length > 4 ? ', …' : '');
      const cover = [T('sbx_hist_approx'), gone.length ? P('sbx_hist_unrec', gone.length, { list: names(gone) }) : '', late.length ? P('sbx_hist_late', late.length, { list: names(late) }) : '', H.capped ? T('sbx_hist_capped') : '', H.starts ? P('past_starts', H.starts) : '', ...(H.past || []).map((x) => this._sbxPastSays(x))].filter(Boolean).map((x) => `<p class="muted">${x}</p>`).join('');
      const row = (x) => {
        const f = x.first;
        if (x.kind === 'runs') return `<li class="bad">${T('sbx_hist_runs_diff', { name: nm(x.id), real: f.real ? t(f.real.t) : T('sbx_hist_never'), here: f.here ? t(f.here.t) : T('sbx_hist_never'), nr: x.real.length, nh: x.here.length })}</li>`;
        return `<li class="bad">${T('sbx_hist_state_diff', { name: nm(x.id), real: f.real ? esc(this._fmtState(x.id, f.real.s)) + ' ' + t(f.real.t) : T('sbx_hist_nothing'), here: f.here ? esc(this._fmtState(x.id, f.here.s)) + ' ' + t(f.here.t) : T('sbx_hist_nothing') })}</li>`;
      };
      return `<div class="sbhistp" role="status"><b>${P('sbx_hist_done', H.n, { from: t(H.from), to: t(H.to) })}</b>${H.cut ? ` <span class="warn">${T('sbx_hist_cut', { t: t(H.until) })}</span>` : ''}`
        + cover + this._sbxCovFold(H)
        + (H.cmp.length ? (diff.length ? `<ul>${diff.map(row).join('')}</ul>` : unrec.length || partly.length ? '' : `<p>${T('sbx_hist_same')}</p>`) + (unrec.length ? `<p class="warn">${P('sbx_hist_unrec_cmp', unrec.length, { list: names(unrec.map((x) => x.id)) })}</p>` : '') + (partly.length ? `<p class="warn">${P('sbx_hist_partly_cmp', partly.length, { list: names(partly.map((x) => x.id)) })}</p>` : '') + (same.length ? `<p class="muted">${T('sbx_hist_same_list', { list: same.map((x) => nm(x.id)).join(', ') })}</p>` : '') : `<p class="muted">${T('sbx_hist_nothing_to')}</p>`)
        + '</div>';
    },
    // o.again: what was done is done again on the new one (another set of automations, the same steps)
    async _sbxReset(o = {}) {
      if (!this._sbx) return;
      const label = this._sbx.label, was = this._sbx.rec ? { steps: this._sbx.rec.steps.slice(), answers: this._sbx.rec.answers.slice() } : null;
      this._sbxKeep();
      this._sbx.asks.forEach((a) => a.res(false));
      this._sbx.eng.stopAll();
      this._sbx.eng.resumeAll();
      this._sbx.speed = 0; this._sbx.exStop = true;
      this._clock.cancel('sbxplay');
      this._clearLit(true);
      const dw = this._dw.state;
      await this._sbxNew(label, null, this._sbx.extra, dw);
      if (this._dw.state !== dw || !this._sbxOn()) return;
      this._renderSbxCtl();
      this._renderChecks();
      this._renderSbx();
      this._refreshStates();
      if (o.again && was && was.steps.length) await this._sbxRedo(was);
    },
    // (0.37.0rc3) a session ended (Start over, Close, the sandbox left) can't be got back, so its steps are kept for
    // the next sandbox of the same function to do again: asked for, never by itself
    _sbxKeep() {
      const g = this._sbx;
      if (g && g.rec && g.rec.steps.length && !g.hist) this._sbxKept = { label: g.label, ver: this._ver ? this._ver.id : '', steps: g.rec.steps.slice(), answers: g.rec.answers.slice() };
    },
    _sbxKeptNow() { const k = this._sbxKept, g = this._sbx; return k && g && k.label === g.label && k.ver === (this._ver ? this._ver.id : '') && !g.rec.steps.length ? k : null; },
    // steps done again on the sandbox as it is (a new one), each a thing done with its sentence
    async _sbxRedo(k) {
      const g = this._sbx;
      if (!g || g.busy || !k) return;
      this._sbxKept = null;
      g.pre = k.answers.slice();
      for (const st of k.steps) { if (this._sbx !== g) return; await this._sbxDo((e) => { this._sbxRec(st); return sbxDoStep(e, st); }); }
      if (this._sbx === g) this._toast(P('sbx_redone', k.steps.length));
    },
    // (0.37.0rc3) a number moved to a value over a time, in ten steps: one thing done, each step recorded
    async _sbxRamp() {
      const d = this._$.drawer, g = this._sbx, id = (d.querySelector('.sbramp') || {}).value, to = parseFloat((d.querySelector('.sbrampto') || {}).value), ms = +((d.querySelector('.sbrampms') || {}).value);
      const from = id && g.eng.get(id) ? parseFloat(g.eng.get(id).state) : NaN;
      if (!isFinite(from) || !isFinite(to) || !(ms > 0)) { this._toast(T('sbx_ramp_bad')); return; }
      const N = 10, dec = Math.max((String(g.eng.get(id).state).split('.')[1] || '').length, (String(to).split('.')[1] || '').length, 1);
      await this._sbxDo(async (e) => {
        for (let i = 1; i <= N; i++) {
          const a = { op: 'advance', ms: Math.round(ms / N) }, b = { op: 'set', id, state: (from + (to - from) * i / N).toFixed(dec) };
          this._sbxRec(a); await sbxDoStep(e, a);
          this._sbxRec(b); await sbxDoStep(e, b);
        }
      });
      this._sbxPick(id, true);
    },
    // (0.37.0rc3) a run picked in History, tried again here: from the home as it was a minute before it, its inputs' real
    // changes replayed for the quarter of an hour after
    async _sbxFromRun() {
      const run = this._litRun, t = run && run.tr && run.tr.timestamp && Date.parse(run.tr.timestamp.start);
      if (!t || this._ver) return;
      await this._openSandbox();
      if (!this._sbxOn()) return;
      await this._sbxHistory('at', { from: t - 60e3, to: Math.min(Date.now(), t + 15 * 60e3) });
    },
    // Home Assistant renders the template, pointed at the sandbox's states and clock (sbxRewrite)
    // the engine that asks (the open sandbox's, or a saved check's being replayed) is the one whose states are read.
    // opt.raw: the text as rendered, as Home Assistant's MQTT platforms take it (render_template would read "64.0" as
    // the number 64; marked at both ends it stays text)
    async _sbxTpl(t, vars, engine, opt) {
      const g = this._sbx, eng = engine || (g && g.eng);
      if (!eng) return { ok: false, err: 'closed' };
      if (this._asFn == null) this._asFn = await this._sbxAsFn();
      if (this._asFn === null) return { ok: false, err: T('sbx_tpl_retry') };
      if (!this._asFn) return { ok: false, err: T('sbx_needs_newer') };
      const rw = sbxRewrite(t), fb_s = {};
      const add = (id) => { const s = eng.get(id); if (s) fb_s[id] = { state: String(s.state), attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated }; };
      eng.changed.forEach((v, id) => add(id));
      for (const x of String(t).matchAll(ENTITY_RE)) add(x[0]);
      if (opt && opt.override) Object.entries(opt.override).forEach(([id, s]) => { if (s) fb_s[id] = { state: String(s.state), attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated }; });
      let variables = {};
      try { variables = JSON.parse(JSON.stringify(vars || {})); } catch (e) { /* only what can be sent */ }
      Object.assign(variables, { fb_s, fb_t: new Date(eng.now).toISOString() });
      if (g && eng === g.eng) g.tplN++;
      const raw = !!(opt && opt.raw);
      try {
        const v = await this._renderRaw(SBX_PRELUDE + (raw ? SBX_RAW + rw.text + SBX_RAW : rw.text), variables);
        return { ok: true, value: raw ? String(v).slice(SBX_RAW.length, -SBX_RAW.length) : v, partly: rw.leftovers };
      } catch (e) { return { ok: false, err: errText(e) }; }
    },
    // (0.37.0) a template worked out by Home Assistant as though some entities were in other states (Explain's What
    // if): the same stand-ins, with no sandbox open. states: { entity_id: { state, attributes, last_changed, last_updated } }
    async _sbxTplIf(t, states, vars) {
      if (this._asFn == null) this._asFn = await this._sbxAsFn();
      if (this._asFn === null) return { ok: false, err: T('sbx_tpl_retry') };
      if (!this._asFn) return { ok: false, err: T('sbx_needs_newer') };
      const rw = sbxRewrite(t);
      let variables = {};
      try { variables = JSON.parse(JSON.stringify(vars || {})); } catch (e) { /* only what can be sent */ }
      Object.assign(variables, { fb_s: states, fb_t: new Date().toISOString() });
      try { return { ok: true, value: await this._renderRaw(SBX_PRELUDE + rw.text, variables), partly: rw.leftovers }; } catch (e) { return { ok: false, err: errText(e) }; }
    },
    // what the sandbox can't know, answered by you
    _sbxAsk(q) {
      const g = this._sbx;
      if (!g) return Promise.resolve(false);
      const key = q.run ? q.run.item.id || '' : '';
      const pre = g.pre.findIndex((a) => a.key === key && a.text === q.text);
      if (pre >= 0) { const v = g.pre.splice(pre, 1)[0].value; g.rec.answers.push({ key, text: q.text, value: v }); return Promise.resolve(v); }
      return new Promise((res) => {
        g.asks.push({ q, res: (v) => { g.asks = g.asks.filter((a) => a.q !== q); g.rec.answers.push({ key, text: q.text, value: v }); res(v); this._renderSbx(); } });
        this._renderSbx();
        if (q.key) this._centerOn(q.key);
      });
    },
    _sbxLogged() {
      this._clock.once('sbx', 120, () => {
        this._renderSbx(); this._refreshStates();
        // a notification sent with buttons of its own (0.11.3): they're there to press
        const g = this._sbx;
        if (g && g.btnSig !== undefined && this._sbxOn() && this._sbxButtons().map((x) => x.action).join('|') !== g.btnSig) this._renderSbxCtl();
      });
    },
    // an entry in words (its color is its row's tone: tlFromSandbox)
    // an action as Home Assistant names it ("Start", "Turn on"), when the frontend has its name
    _sbxSvc(id) {
      const [dom, svc] = String(id || '').split('.'), all = this._hass && this._hass.services;
      if (!svc || !all || !all[dom] || !all[dom][svc]) return '';
      let name = '';
      try { name = (this._hass.localize && this._hass.localize(`component.${dom}.services.${svc}.name`)) || ''; } catch (e) { name = ''; }
      return name || all[dom][svc].name || humanize(svc);
    },
    // a test in the sandbox: done on its states instead of your home's
    async _sbxTest(t) {
      const id = t.target, run = (fn) => this._sbxDo(fn);
      switch (t.kind) {
        case 'state': await run((e) => e.userSet(id, t.state)); return true;
        case 'event': await run((e) => e.userEvent(t.event_type, t.event_data || {})); return true;
        case 'run': await run((e) => e.userRun(id, !t.skip_condition)); return true;
        case 'action': await run((e) => e.userCall(t.service, t.data || {}, [id])); return true;
        case 'notify': await run((e) => e.userCall(t.service, t.data || {}, id.includes(':') ? [] : [id])); return true;
        case 'mqtt': await run((e) => e.userMqtt(t.topic, t.payload)); return true;
        default: this._toast(T('sbx_no_test')); return false;
      }
    },
    // a step you did, kept for a check; two clock moves in a row are one
    _sbxRec(step) {
      const g = this._sbx;
      if (!g || !g.rec) return;
      const last = g.rec.steps[g.rec.steps.length - 1];
      if (step.op === 'advance' && last && last.op === 'advance' && g.lastAdv === last) { last.ms += step.ms; return; }
      g.rec.steps.push(step);
      g.lastAdv = step.op === 'advance' ? step : null;
    },
    // what one thing you did came to, in a sentence: what it started, what it changed, what it left waiting
    _sbxSum(act) {
      const g = this._sbx, log = g.eng.log.filter((e) => e.id >= act.a && e.id <= act.b), nm = (k) => this._boxName(k);
      const started = [...new Set(log.filter((e) => e.kind === 'trigger').map((e) => e.key))];
      const changed = new Map();
      // (each as it came out of it: the state it was left in, where that changed; where it stayed as it was, what of it did.
      // A timer started and then restarted became active: that is what came of it, not that it was last restarted)
      const moved = new Set(), sets = new Map();
      log.filter((e) => e.kind === 'state' && e.by !== 'you').forEach((e) => { if (attrOnly(e)) sets.set(e.key, Object.assign(sets.get(e.key) || {}, e.attrs)); else { moved.add(e.key); changed.set(e.key, ` → ${e.to}`); } });
      sets.forEach((a, k) => { if (!moved.has(k)) changed.set(k, `: ${Object.entries(a).map(([n, v]) => `${n.replace(/_/g, ' ')} → ${v}`).join(', ')}`); });
      const due = g.eng.pending().filter((x) => x.at > g.eng.now);
      const list = (xs, n) => xs.slice(0, n).join(', ') + (xs.length > n ? ' ' + T('sbx_sum_more', { n: xs.length - n }) : '');
      const parts = [];
      parts.push(started.length ? P('sbx_sum_started', started.length) + ': ' + list(started.map(nm), 3) : T('sbx_sum_none'));
      if (changed.size) parts.push(T('sbx_sum_changed', { what: list([...changed].map(([k, v]) => `${nm(k)}${v}`), 3) }));
      if (log.some((e) => e.kind === 'pause')) parts.push(T('sbx_sum_paused'));
      else if (due.length) parts.push(T('sbx_sum_next', { what: due[0].label, t: this._sbxWhen(due[0].at) }));
      return parts.join('; ') + '.';
    },
    // back to before one of your steps (0.11.2): a new engine from the same start, your steps before it done again
    // (answers you gave reused), the rest dropped
    async _sbxRewind(k) {
      const g = this._sbx;
      if (!g || g.busy) return;
      const steps = g.rec.steps.slice(0, Math.max(0, k)), answers = g.rec.answers.slice(), breaks = new Set(g.eng.breaks), stepping = g.eng.stepping;
      g.busy = true;
      g.speed = 0; this._clock.cancel('sbxplay');
      g.asks.forEach((a) => a.res(false)); g.asks = [];
      g.eng.stopAll(); g.eng.resumeAll();
      this._clearLit(true);
      this._renderSbx();
      g.pre = answers; g.rec.steps = []; g.rec.answers = []; g.acts = []; g.lastAdv = null; g.sel = null; g.hist = null;
      const eng = g.eng = new Sandbox(g.opts);
      eng.breaks = breaks;
      await eng.start();
      try {
        for (const st of steps) {
          const from = eng.seq, step0 = g.rec.steps.length;
          g.rec.steps.push(st);
          await sbxDoStep(eng, st);
          await eng.settle();
          if (eng.seq > from) { const act = { a: from + 1, b: eng.seq, step0 }; act.sum = this._sbxSum(act); g.acts.push(act); }
        }
      } finally { g.busy = false; }
      // how devices answer comes back with your steps (it's one of them); breakpoints and stepping stay as they were
      eng.stepping = stepping;
      if (this._sbx !== g) return;
      this._renderSbxCtl();
      this._renderSbx();
      this._refreshStates();
      this._toast(steps.length ? P('sbx_rewound', steps.length) : T('sbx_rewound_0'));
    },
}, sandboxPartControls, sandboxPartExplore, sandboxPartFlow, sandboxPartPanes);
