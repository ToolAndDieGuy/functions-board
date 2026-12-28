import { analyze, bothWays, btn, canon, cleanCheck, cleanRule, condText, dialog, dialogFoot, errText, esc, EXACT_RE, field, findProblems, fmtDurLong, fold, FN_RULES_ID, helpBtn, isRule, markProblems, P, probKey, QUIET_DAYS, row, runCheck, runRule, sbxGoing, sbxDoStep, sbxZwLabel, section, seekLanes, seg, shorten, splitDismissed, T, TGT_RE, uid, unhtml, CHECK_WAIT_MAX, typedNumber, attrOnly, attrStr, lead } from '../lib/index.js';

export const problemsPart = {
    /* ======================================================================================================
       part: problems: problems and saved checks: counting, the drawer, dismissing, replaying checks Owns _probs,
       _checkRes, _probScanning, _chkEdit (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        // a rule's entity picked: its own states to choose from
        change: (t) => { if (t.name === 'ckxk' || t.name === 'ckxid') { this._checkAddSync(); return true; } if (!t.dataset || (t.dataset.ckr == null && !(t.dataset.ckst != null && t.type === 'number'))) return false; if (t.dataset.ckr == null) this._checkNumMarks(true); else this._checkRulePick(t); return true; },
        state: () => { this._probs = new Map(); this._checkRes = new Map(); },
        // problems and saved checks
        actions: {
          'chk-save': () => { this._checkSaveDlg(); },
          'chk-save-go': () => { this._checkSaveGo(); },
          'chk-run': (el) => { this._runChecks(this._data.ui.current, el.dataset.id ? [el.dataset.id] : null, true); },
          'chk-replay': (el) => { this._checkReplay(el.dataset.id); },
          'chk-again': (el) => this._checkAgain(el.dataset.id),
          'chk-explore-from': (el) => { this._ha.quiet(this._checkExplore(el.dataset.id), 'the sandbox says what it couldn\'t do', null); },
          'chk-del': (el) => { this._checkDel(el.dataset.id); },
          'chk-edit': (el) => { this._checkEditDlg(el.dataset.id); },
          'chk-edit-go': () => { this._checkEditGo(); },
          'chk-edit-mine': () => { this._checkEditMine(); },
          'chk-edit-theirs': () => { this._checkEditTheirs(); },
          'chk-rule': (el) => { this._checkEditDlg(el.dataset.id, true); },
          'chk-r-add': () => { this._checkRuleAdd(); },
          'rules-edit': (el) => { this._rulesDlg(el.dataset.add === '1'); },
          // (0.39.0b3) the rules' editor opened on a rule offered elsewhere (Explore's suggestions), to change before it is added
          'rules-edit-from': (el) => { let x = null; try { x = JSON.parse(el.dataset.x); } catch (e) { /* no rule: the editor as it is */ } this._rulesDlg(false, x); },
          'chk-st-up': (el) => { this._checkEditMove(+el.dataset.i, -1); },
          'chk-st-down': (el) => { this._checkEditMove(+el.dataset.i, 1); },
          'chk-st-del': (el) => { this._checkEditDrop('steps', +el.dataset.i); },
          'chk-x-del': (el) => { this._checkEditDrop('expect', +el.dataset.i); },
          'chk-x-add': () => { this._checkEditAdd(); },
          'chk-export': (el) => { this._checkExport(el.dataset.id); },
          'chk-copy': () => { this._checkCopy(); },
          'chk-import': () => { this._checkImportDlg(); },
          'chk-import-go': () => { this._checkImportGo(); },
          'problems': (el) => { if (this._dw.state && this._dw.state.mode === 'problems' && !this._dw.state.dismissed && !el.closest('.drawer')) this._closeDrawer(); else this._openProblems(); },
          'pdis-list': (el) => { if (this._dw.state && this._dw.state.mode === 'problems' && this._dw.state.dismissed && !el.closest('.drawer')) this._closeDrawer(); else this._openProblems(true); },
          'prob-more': (el) => { this._probMoreMenu(el); },
          'pdis': (el) => { this._probDismiss(el.dataset.k, 'off'); },
          'pdis-back': (el) => { this._probDismiss(el.dataset.k, 'back'); },
          'pdis-ever': (el) => { this._probDismiss(el.dataset.k, 'ever'); },
          'pdis-unever': () => { this._probDismiss(null, 'unever'); },
          'prob-go': (el) => { const k = el.dataset.key; if (this._model && this._model.nodes.has(k)) { this._select(k); this._centerOn(k); } },
          'prob-open': (el) => { const n = this._model && this._model.nodes.get(el.dataset.key); if (n) this._openItem(n); },
          'pquiet-days': (el) => { this._setQuietDays(+el.dataset.v); },
          'pquiet-off': (el) => this._quietTurnOff(el.dataset.key),
        },
      };
    },
    _checkCompact() {
      // narrow board (phone, small dashboard column): the list becomes a drawer over the board, closed by default.
      // A detached or hidden board reports width 0: that says nothing about its size, so keep the mode.
      const w = this._$.board.clientWidth;
      if (!w || !this.isConnected) return;
      const c = w < 1000;
      if (c === !!this._compact) { this._barRoom(); return; }
      this._compact = c; this._listOpen = false; this._legendOpen = false;
      this._$.board.classList.toggle('compact', c);
      // (0.37.0) a narrow board has its own choice of board or list
      if (this._data) this._olApply();
      this._placeUndo(c);
      this._barRoom();
      // (0.37.0) a narrow board's panel is a sheet; a wide one's is beside the board
      this._inspWidth();
      // what is lit keeps to the board the drawer leaves, at this width too
      this._clock.frame('litfit', () => this._fitLitbar());
      this._renderList(); this._renderLegend();
      if (this._model && this._data) {
        // the board changed size class (window resized, phone rotated): use that size's own view
        const v = this._viewFor(this._model.label);
        if (v) { this._view = Object.assign({ x: 40, y: 40, k: 1 }, v); this._applyView(); } else this._fit();
      }
    },
    // on a narrow board the toolbar is a bar along the bottom: the board and its panels end above it, whatever its
    // height (a phone's gesture bar adds to it: the safe area)
    _barRoom() {
      const h = this._compact ? this._$.tools.offsetHeight : 0;
      if (this._compact && h) this._$.board.style.setProperty('--fb-barh', h + 'px');
      else this._$.board.style.removeProperty('--fb-barh');
    },
    /* ---------- saved checks (0.9.0): keep a sandbox run with what should come of it; replayed on the current
       configs after every change, a failing one is a problem ---------- */
    // the states a check starts from: the function's own entities and what they point at (big attributes left out)
    // (0.37.2, N23) ids: these too (what the run read that isn't on the board: the sun a sun condition reads)
    _checkStart(states, ids) {
      const out = {}, m = this._model;
      if (!m) return out;
      [...m.nodes.keys(), ...(ids || [])].filter((k) => EXACT_RE.test(k) && states[k] && !out[k]).forEach((k) => {
        const a = {};
        Object.entries(states[k].attributes || {}).forEach(([n, v]) => { try { if (JSON.stringify(v).length <= 400) a[n] = v; } catch (e) { /* not kept */ } });
        out[k] = { state: String(states[k].state), attributes: a };
      });
      return out;
    },
    _checkName(k) { return this._model && this._model.nodes.has(k) ? this._model.nodes.get(k).name : this._nameOf(k); },
    _chkStepText(s) {
      const nm = (k) => esc(this._checkName(k));
      if (s.op === 'set' && s.attrs && s.state == null) return T('chk_s_attr', { name: nm(s.id), what: esc(Object.entries(s.attrs).map(([k, v]) => `${k} ${v}`).join(', ')) });
      if (s.op === 'set') return T('chk_s_set', { name: nm(s.id), state: esc(s.attrs && s.attrs.event_type ? s.attrs.event_type : s.state) });
      if (s.op === 'press') return T('chk_s_press', { what: esc(((() => { try { const o = JSON.parse(s.key); return [o.type, o.subtype].filter(Boolean).join(' · '); } catch (e) { return ''; } })()) || '') });
      if (s.op === 'zwave') {
        const z = this._sbx && this._sbx.eng && this._sbx.eng.zw.get(s.dev), v = z && z.byId.get(s.id);
        return T('chk_s_zwave', { dev: nm('device:' + s.dev), what: esc((v && (v.label || v.property_name || v.property)) || s.id), val: esc(v ? sbxZwLabel(v, s.value) : String(s.value)) });
      }
      if (s.op === 'behave') return T('chk_s_behave', { name: nm(s.id), how: esc(s.how === 'slow' && s.ms ? `${s.how} (${fmtDurLong(s.ms)})` : s.how) });
      if (s.op === 'ha') return s.event === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts');
      if (s.op === 'webhook') return T('sbx_webhook_called', { id: esc(s.id) });
      if (s.op === 'tag') return T('sbx_tag_scanned', { tag: esc(s.tag) });
      if (s.op === 'calendar') return s.event === 'end' ? T('sbx_cal_ends', { name: nm(s.id), summary: esc(s.summary) }) : T('sbx_cal_starts', { name: nm(s.id), summary: esc(s.summary) });
      if (s.op === 'say') return T('sbx_said', { s: esc(s.text) });
      if (s.op === 'event') return T('chk_s_event', { type: esc(s.type) });
      if (s.op === 'mqtt') return T('chk_s_mqtt', { topic: esc(s.topic), payload: esc(shorten(s.payload, 40)) });
      if (s.op === 'run') return T('chk_s_run', { name: nm(s.id) });
      // (a part of a second is said as it is: as a clock time, half a second read "+0:01")
      if (s.op === 'advance') return T('chk_s_advance', { dur: esc(s.ms % 1000 ? `${s.ms / 1000} ${T('chk_e_s')}` : fmtDurLong(s.ms)) });
      return T('chk_s_next');
    },
    // what the run in the sandbox suggests checking: states that changed, and how each automation and script ended
    _checkSuggest() {
      const g = this._sbx, eng = g.eng, out = [];
      // what the function changed (whatever you set yourself is a step, not an outcome), as it ended
      // (0.39.0b3) its state where that changed; where it stayed as it was, the attributes that did (a fan mode, a brightness):
      // "the thermostat ends heat" passes whatever the automation set its fan to
      const byFn = new Map();
      eng.log.filter((e) => e.kind === 'state' && e.by !== 'you' && EXACT_RE.test(e.key || '') && !/^(automation|script)\./.test(e.key)).forEach((e) => { const q = byFn.get(e.key) || { moved: false, attrs: new Set() }; if (attrOnly(e)) Object.keys(e.attrs).forEach((a) => q.attrs.add(a)); else q.moved = true; byFn.set(e.key, q); });
      byFn.forEach((q, k) => {
        const v = eng.get(k);
        if (!v) return;
        if (q.moved) out.push({ x: { k: 'state', id: k, state: String(v.state) }, on: true });
        else [...q.attrs].forEach((a) => { const s = attrStr((v.attributes || {})[a]); if (s != null && typeof v.attributes[a] !== 'object') out.push({ x: { k: 'attr', id: k, attr: a, state: s }, on: true }); });
      });
      const runs = new Map();
      eng.log.filter((e) => e.kind === 'run').forEach((e) => { const r = runs.get(e.key) || []; r.push(e.outcome); runs.set(e.key, r); });
      runs.forEach((r, k) => { if (r.includes('finished')) out.push({ x: { k: 'ran', id: k }, on: true }); else if (r.includes('stopped')) out.push({ x: { k: 'stopped', id: k }, on: true }); });
      // (0.39.0b4) one whose run isn't over has nothing to expect of it yet: not that it ran to the end, and not that it doesn't run
      const going = new Set(sbxGoing(eng).map((x) => x.key));
      [...this._model.nodes.values()].filter((n) => n.kind === 'member' && /^(automation|script)$/.test(n.domain) && !runs.has(n.key) && !going.has(n.key)).forEach((n) => out.push({ x: { k: 'notran', id: n.key }, on: false }));
      // (0.39.0) the function's rules, to be held to here too: one this run breaks, ticked (it is why it is worth keeping)
      const fnHas = new Set(this._fnRules(g.label).map((x) => canon(x)));
      this._checkRules(g.label).filter((x) => !fnHas.has(canon(x))).forEach((x) => { const r = runRule(x, seekLanes(eng, g.rec.at), eng.now, eng.log, sbxGoing(eng)); out.push({ x, on: !r.ok && !r.unsure.length }); });
      return out;
    },
    _renderChecks(soft) {
      // (0.37.0) the function's Checks tab lists them too
      this._checksDraw();
      // (0.37.0) in the sandbox they are a tab of their own, beside the timeline, with their number on it (Save as a
      // check is also beside Undo, under what was just done)
      const d = this._$.drawer, box = d.querySelector('.sbchk'), g = this._sbx;
      if (!box || !g) return;
      const label = g.label, list = this._ver ? [] : this._checksOf(label), have = this._checkRes.get(label) || {};
      const can = !this._ver && !!g.rec && g.rec.steps.length > 0, sig = [list.map((c) => c.id + c.name).join(), can, have.at || 0].join('|');
      const tab = d.querySelector('.sbtabs [data-tab="chk"]');
      if (tab) { tab.hidden = !!this._ver; const n = tab.querySelector('.fbn'); if (n) { n.textContent = list.length || ''; n.hidden = !list.length; } }
      if (soft && box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      this._put(box, this._ver ? '' : this._checksHtml(label, { sandbox: true, can }));
    },
    // again: the saved check this run is a new recording of (it is saved over)
    _checkSaveDlg(again) {
      const g = this._sbx;
      if (!g || !g.rec || !g.rec.steps.length || this._ver) return;
      const had = again ? again.expect.map((x) => canon(x)) : [];
      const sug = (again ? again.expect.map((x) => ({ x, on: true })) : []).concat(this._checkSuggest().filter((s) => !had.includes(canon(s.x))).map((s) => (again ? { x: s.x, on: false } : s))), m = this._$.modal, going = [...new Set(sbxGoing(g.eng).map((x) => x.key))];
      this._chkDraft = { sug, again: again || null };
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#saved-checks',
        cls: 'ckdlg', icon: 'mdi:clipboard-check-outline', title: again ? T('chk_again_h') : T('chk_save_h'), lead: again ? T('chk_again_lead') : T('chk_save_lead'),
        body: ''
          + field({ label: T('chk_name'), control: `<input name="ckname" maxlength="160" value="${esc(again ? again.name : unhtml(this._chkStepText(g.rec.steps[0])))}">` })
          + section({ title: T('chk_steps_h'), body: `<ol class="cksteps">${g.rec.steps.map((x) => `<li>${this._chkStepText(x)}</li>`).join('')}</ol>` })
          + section({ title: T('chk_expect_h'), body: sug.length ? sug.map((s, i) => `<label class="chk"><input type="checkbox" name="ckx" value="${i}"${s.on ? ' checked' : ''}><span>${this._expText(s.x)}</span></label>`).join('') : `<p class="muted">${T('chk_expect_none')}</p>` })
          + (going.length ? `<p class="muted ckgoing">${esc(T('chk_save_going', { what: going.map((k) => this._checkName(k)).join(', ') }))}</p>` : '')
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-save-go', text: again ? T('chk_again_b') : T('chk_save_b') } }),
      });
      const n = m.querySelector('input[name="ckname"]'); if (n) { n.focus(); n.select(); }
    },
    _checkSaveGo() {
      const g = this._sbx, m = this._$.modal, d = this._chkDraft;
      if (!g || !d) return;
      const expect = [...m.querySelectorAll('input[name="ckx"]:checked')].map((x) => d.sug[+x.value].x);
      if (!expect.length) { m.querySelector('.dval').textContent = T('chk_pick_one'); return; }
      const label = g.label, was = d.again && this._checksOf(label).find((x) => x.id === d.again.id);
      const c = cleanCheck({ id: was ? was.id : uid(), name: m.querySelector('input[name="ckname"]').value.trim() || T('chk_default'), at: g.rec.at, start: Object.assign(this._checkStart(g.eng.real, [...g.eng.reads].filter((k) => !g.rec.items.includes(k))), g.rec.start), items: g.rec.items, steps: g.rec.steps, answers: g.rec.answers, expect });
      if (!c) { m.querySelector('.dval').textContent = T('chk_cant'); return; }
      // (0.36.4, D23) over what a check may hold: not saved cut short, said
      if (c.cut) { m.querySelector('.dval').textContent = T('chk_too_big', { what: c.cut.join(', ') }); return; }
      this._setChecks(label, was ? this._checksOf(label).map((x) => (x.id === c.id ? c : x)) : this._checksOf(label).concat([c]));
      this._save();
      this._closeModal();
      this._toast(T('chk_saved', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    _checkDel(id) {
      const label = this._data.ui.current, cur = this._checksOf(label), c = cur.find((x) => x.id === id);
      if (!c) return;
      this._setChecks(label, cur.filter((x) => x.id !== id));
      const r = this._checkRes.get(label); if (r) r.res.delete(id);
      this._save();
      this._renderChecks();
      this._applyCheckProblems(label);
      this._toast(T('chk_deleted', { name: c.name }));
    },
    _checksSoon(label) { this._clock.after('checks', 400, () => this._runChecks(label)); },
    _clearCheckRes(label) { this._checkRes.delete(label); },
    // how each of a function's checks did on the configs as they are (check id → result), for the Checks tab
    _checkResOf(label) { const h = this._checkRes.get(label); return (h && h.res) || new Map(); },
    _checkCovered(label, k) {
      if (!k.startsWith('c_')) return true;
      const ci = k.indexOf('|check:'), cid = ci > 0 ? k.slice(ci + 7) : '';
      if (!cid || !this._checksOf(label).some((c) => c.id === cid)) return true;
      const rec = this._checkRes.get(label);
      return !!(rec && rec.res.has(cid));
    },
    // ---- editing a saved check (0.11.2): its name, its steps (order, values, taking one out) and what it expects
    // (each one's state, taking one out, adding one); saved through cleanCheck as a new one is
    // rule: opened to add one
    _checkEditDlg(id, rule) {
      const c = this._checksOf(this._data.ui.current).find((x) => x.id === id);
      if (!c || this._ver) return;
      this._chkEdit = this._checkEditOn({ id, c: JSON.parse(JSON.stringify(c)) });
      if (rule) { this._checkRuleAdd(); return; }
      this._checkEditDraw();
      const n = this._$.modal.querySelector('input[name="ckname"]'); if (n) n.focus();
    },
    // (0.39.0) the function's own rules, in the same dialog: only its Rules. add: opened to add one. x: with this one added
    _rulesDlg(add, x) {
      const label = this._data.ui.current;
      if (!label || this._ver) return;
      this._chkEdit = this._checkEditOn({ id: FN_RULES_ID, fn: true, c: this._fnRulesDraft(label) });
      if (x && cleanRule(x)) {
        this._chkEdit.c.expect.push(cleanRule(x)); this._checkEditDraw();
        // (it is the last one: brought into view, with the focus on its first control)
        const f = [...this._$.modal.querySelectorAll('select[data-ckr][data-f="k"]')].pop(); if (f) { f.focus(); f.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      if (add || !this._chkEdit.c.expect.length) { this._checkRuleAdd(); return; }
      this._checkEditDraw();
    },
    // ---- (0.39.0b3) a dialog that edits a kept record saves over what it opened on, never over what someone saved since.
    // What is kept of it now: the check (null: deleted meanwhile), or the function's rules
    _checkEditNow(d) { const label = this._data.ui.current; return d.fn ? this._fnRules(label) : this._checksOf(label).find((x) => x.id === d.id) || null; },
    // ... noted as the dialog opens: the function it is of, and what it was opened on
    _checkEditOn(d) { return Object.assign(d, { label: this._data.ui.current, was: canon(this._checkEditNow(d)), newer: null, over: false, bad: new Map() }); },
    // ... and asked as it saves: 'changed' or 'gone' when it isn't what it was opened on, null when it is (or when the
    // person said to save over it)
    _checkEditNewer(d) {
      if (d.over) return null;
      const now = this._checkEditNow(d);
      return d.label !== this._data.ui.current || now == null ? 'gone' : canon(now) !== d.was ? 'changed' : null;
    },
    // mine: saved over what is there now (a check deleted meanwhile: as a new one). Asked for by name, once
    _checkEditMine() { const d = this._chkEdit; if (!d) return; d.over = true; d.newer = null; this._checkEditGo(); },
    // theirs: the dialog shows what is kept now, and what was written here is let go (deleted meanwhile: there is nothing to show)
    _checkEditTheirs() {
      const d = this._chkEdit, now = d && this._checkEditNow(d);
      if (!d) return;
      if (now == null || d.label !== this._data.ui.current) { this._chkEdit = null; this._closeModal(); return; }
      d.c = d.fn ? this._fnRulesDraft(d.label) : JSON.parse(JSON.stringify(now));
      this._checkEditOn(d);
      this._checkEditDraw();
    },
    // (0.39.0b8) the one way a function's rules change, wherever they are changed (the dialog, a guess of Explore's): every
    // check is run again, held to them, and whatever shows what they come to is drawn again (an open comparison runs again by
    // itself). Explore's didn't run the checks, and a rule added there was said to be tested by none
    _rulesChanged(label, rules) {
      this._setFnRules(label, rules);
      this._checkRes.delete(label);
      this._save();
      this._renderChecks();
      this._checksDraw();
      this._cmpDraw();
      if (this._sbx) this._renderSbx();
      this._runChecks(label, null, true);
    },
    // a rule added to it (ui/rules.js writes the line)
    _checkRuleAdd() {
      const d = this._chkEdit;
      if (!d) return;
      this._checkEditRead();
      const x = d.fn ? this._ruleNew(d.c, 'atmost') || this._ruleNew(d.c, 'apart') : this._ruleNew(d.c, 'apart') || this._ruleNew(d.c, 'times');
      if (!x) { this._checkEditDraw(); this._$.modal.querySelector('.dval').textContent = d.fn ? T('rules_nothing') : T('chk_rule_two'); return; }
      d.c.expect.push(this._ruleBlank(x));
      this._checkEditDraw();
      const f = [...this._$.modal.querySelectorAll('select[data-ckr][data-f="k"]')].pop();
      if (f) { f.focus(); f.scrollIntoView({ block: 'nearest' }); }
    },
    // one of a rule's controls changed: the rest of its sentence follows
    _checkRulePick(t) {
      const d = this._chkEdit, i = +t.dataset.ckr, f = t.dataset.f, was = d && d.c.expect[i];
      if (!isRule(was)) return;
      const old = Object.assign({}, was), ent = f === 'id' || f === 'other' || f === 'attr' || f === 'otherAttr';
      // (a number, or its unit: read, and what is wrong with it said beside it)
      if (f === 'secs' || f === 'n' || f === 'unit') { this._checkNumMarks(true); return; }
      this._checkEditRead();
      if (ent) { if (old[f] == null) delete d.c.expect[i][f]; else d.c.expect[i][f] = old[f]; }
      const x = this._rulePicked(d.c, d.c.expect[i], f, t.value);
      // (another kind that this check has too little for: said, and the rule stays as it was)
      if (!x) { if (f === 'k') { this._checkEditDraw(); this._$.modal.querySelector('.dval').textContent = T('chk_rule_two'); } return; }
      // (the same sentence about another thing keeps a number typed wrong, to be fixed; another kind starts over)
      if (d.bad.has(was)) { if (x.k === was.k) d.bad.set(x, d.bad.get(was)); d.bad.delete(was); }
      d.c.expect[i] = x;
      this._checkEditDraw();
      const el = this._$.modal.querySelector(`select[data-ckr="${i}"][data-f="${f}"]`);
      if (el) el.focus();
    },
    // what's typed in the dialog, into the draft (before it's drawn again or saved)
    _checkEditRead() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      const n = m.querySelector('input[name="ckname"]'); if (n) d.c.name = n.value;
      m.querySelectorAll('input[data-ckst]').forEach((x) => {
        const s = d.c.steps[+x.dataset.ckst];
        if (!s) return;
        if (s.op === 'set' && !(s.attrs && s.state == null)) s.state = x.value;
        else if (s.op === 'advance') { const r = typedNumber(x.value, { unit: 1000, max: CHECK_WAIT_MAX }); if (r.bad) d.bad.set(s, { ms: { raw: x.value, why: r.bad } }); else { d.bad.delete(s); s.ms = r.v; } }
        else if (s.op === 'event') s.type = x.value;
      });
      d.c.expect.forEach((x, i) => { if (!isRule(x)) return; const b = this._ruleRead(m, i, x); if (b) d.bad.set(x, b); else d.bad.delete(x); });
      m.querySelectorAll('input[data-ckx]').forEach((x) => { const e = d.c.expect[+x.dataset.ckx]; if (e && (e.k === 'state' || e.k === 'attr')) e.state = x.value; });
    },
    // (0.39.0b3) what is wrong with the numbers typed, said beside each, in place: nothing is drawn again, so a press on
    // Save that took the focus from the field still lands. read: the dialog is read first
    _checkNumMarks(read) {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      if (read) this._checkEditRead();
      const mark = (inp, on) => { if (on) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); };
      m.querySelectorAll('li[data-rule]').forEach((li) => {
        const i = +li.dataset.rule, b = d.bad.get(d.c.expect[i]), say = li.querySelector('.ckbad'), text = this._ruleBadText(b);
        li.querySelectorAll('input[data-ckr]').forEach((inp) => mark(inp, !!(b && b[inp.dataset.f])));
        if (say && say.textContent !== text) say.textContent = text;
      });
      m.querySelectorAll('input[data-ckst][type="number"]').forEach((inp) => {
        const b = d.bad.get(d.c.steps[+inp.dataset.ckst]), say = inp.parentNode.querySelector('.ckbad'), text = b ? this._numBadText(b.ms.why, 'wait') : '';
        mark(inp, !!b);
        if (say && say.textContent !== text) say.textContent = text;
        // (its reason goes under the step, on a line of its own: beside the field it squeezed the row on a phone)
        inp.parentNode.classList.toggle('ckwrong', !!b);
      });
    },
    _checkEditDraw() {
      const d = this._chkEdit, m = this._$.modal, c = d.c, unsaid = c.expect.some((x) => this._ruleUnsaid(x));
      // (0.39.0b3) it was saved elsewhere since this was opened (another tab, another person): said, with what can be done.
      // What is written here stays as it is until one of the two is picked
      const newer = !d.newer ? '' : `<div class="cknewer" role="alert"><ha-icon icon="mdi:account-alert-outline" aria-hidden="true"></ha-icon><div><p>${d.newer === 'gone' ? T('chk_newer_gone') : d.fn ? T('chk_newer_rules') : T('chk_newer')}</p><div class="cknewb">`
        + `${btn({ act: 'chk-edit-mine', icon: 'mdi:content-save-alert-outline', text: d.newer === 'gone' ? T('chk_newer_new') : T('chk_newer_mine') })}${btn({ kind: 'text', act: 'chk-edit-theirs', icon: 'mdi:reload', text: d.newer === 'gone' ? T('chk_newer_drop') : T('chk_newer_theirs') })}</div></div></div>`;
      const stepField = (i, s) => (s.op === 'set' && !(s.attrs && s.state == null) ? `<input data-ckst="${i}" aria-label="${esc(T('chk_e_value', { name: this._checkName(s.id) }))}" value="${esc(s.state == null ? '' : s.state)}">`
        : s.op === 'advance' ? `<input data-ckst="${i}" type="number" min="0" step="any" inputmode="decimal" aria-label="${esc(T('chk_e_seconds'))}" value="${esc(d.bad.has(s) ? d.bad.get(s).ms.raw : (s.ms || 0) / 1000)}"${d.bad.has(s) ? ' aria-invalid="true"' : ''}><span class="muted">${T('chk_e_s')}</span><span class="ckbad" role="alert">${d.bad.has(s) ? esc(this._numBadText(d.bad.get(s).ms.why, 'wait')) : ''}</span>`
          : s.op === 'event' ? `<input data-ckst="${i}" aria-label="${esc(T('sbx_event_type'))}" value="${esc(s.type || '')}">` : '');
      const off = (x) => (x ? ' disabled' : '');
      const steps = c.steps.map((s, i) => `<li class="ckeo${d.bad.has(s) ? ' ckwrong' : ''}" data-key="st${i}"><span class="cket">${this._chkStepText(s)}</span>${stepField(i, s)}`
        + `<button class="ib" data-act="chk-st-up" data-i="${i}" title="${esc(T('chk_e_up'))}"${off(i === 0)}><ha-icon icon="mdi:arrow-up"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-down" data-i="${i}" title="${esc(T('chk_e_down'))}"${off(i === c.steps.length - 1)}><ha-icon icon="mdi:arrow-down"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-del" data-i="${i}" title="${esc(T('chk_e_drop_step'))}"${off(c.steps.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`).join('');
      const rules = c.expect.map((x, i) => (isRule(x) ? this._ruleHtml(c, x, i, !d.fn && c.expect.length < 2, d.fn, d.bad.get(x)) : '')).join(''), later = this._sync.later(this._data.ui.current, d.id);
      if (d.fn) {
        const held = this._checkRules(this._data.ui.current).filter((x) => x.k !== 'times').length;
        m.hidden = false;
        m.innerHTML = dialog({ help: 'testing#rules',
          cls: 'ckdlg ckfn', icon: 'mdi:ruler', title: T('rules_h', { fnName: esc(this._fnName(this._data.ui.current)) }), lead: T('rules_lead'), wide: true,
          body: `${rules ? `<ul class="cksteps cked">${rules}</ul>` : `<p class="muted">${T('rules_none')}</p>`}${btn({ kind: 'text', act: 'chk-r-add', icon: 'mdi:plus', text: T('chk_rule_add') })}${held ? `<p class="muted">${P('rules_in_checks', held)}</p>` : ''}${newer}<div class="dval" role="status"></div>`,
          foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-edit-go', text: T('save'), disabled: unsaid }, reason: unsaid ? T('chk_rule_unsaid') : '' }),
        });
        return;
      }
      const exps = c.expect.map((x, i) => (isRule(x) ? '' : `<li class="ckeo" data-key="x${i}"><span class="cket">${x.k === 'state' ? T('chk_x_state', { name: esc(this._checkName(x.id)), state: '' }) : x.k === 'attr' ? T('chk_x_state', { name: esc(this._subjName(x.id, x.attr)), state: '' }) : this._expText(x)}</span>${x.k === 'state' || x.k === 'attr' ? `<input data-ckx="${i}" aria-label="${esc(T('chk_e_state'))}" value="${esc(x.state)}">` : ''}`
        + `<button class="ib" data-act="chk-x-del" data-i="${i}" title="${esc(T('chk_e_drop_x'))}"${off(c.expect.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`)).join('');
      // what an expectation can be about: what it starts from, what took part, and what's on the board
      const ids = [...new Set(Object.keys(c.start).concat(c.items, this._model ? [...this._model.nodes.keys()].filter((k) => !k.includes(':')) : []))].sort((a, b) => this._checkName(a).localeCompare(this._checkName(b)));
      const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#saved-checks',
        cls: 'ckdlg', icon: 'mdi:clipboard-edit-outline', title: T('chk_edit_h'), lead: T('chk_edit_lead'), wide: true,
        body: ''
          + field({ label: T('chk_name'), control: `<input name="ckname" maxlength="160" value="${esc(c.name)}">` })
          + section({ title: T('chk_steps_h'), body: `<ol class="cksteps cked">${steps}</ol>` })
          + section({ title: T('chk_expect_h'), body: `<ul class="cksteps cked">${exps}</ul>` })
          + `<div class="ckadd"><select name="ckxk" aria-label="${esc(T('chk_e_kind'))}">${opt('state', T('chk_e_k_state'))}${opt('attr', T('chk_e_k_attr'))}${opt('ran', T('chk_e_k_ran'))}${opt('stopped', T('chk_e_k_stopped'))}${opt('notran', T('chk_e_k_notran'))}</select>`
          + `<select name="ckxid" aria-label="${esc(T('chk_e_what'))}">${ids.map((k) => opt(k, this._checkName(k))).join('')}</select><select name="ckxa" aria-label="${esc(T('chk_rule_attr'))}" hidden></select><input name="ckxs" aria-label="${esc(T('chk_e_state'))}" placeholder="${esc(T('chk_e_state'))}"><button class="chip" data-act="chk-x-add">${T('chk_e_add')}</button></div>${later ? `<p class="muted">${P('chk_later', later)}</p>` : ''}`
          + fold({ key: 'ckrules', cls: 'ckrfold', open: !!rules, title: T('chk_rules_own'), body: `<p class="muted">${T('chk_rules_lead')}</p>${rules ? `<ul class="cksteps cked">${rules}</ul>` : ''}${btn({ kind: 'text', act: 'chk-r-add', icon: 'mdi:plus', text: T('chk_rule_add') })}` })
          + `${newer}<div class="dval" role="status"></div>`,
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-edit-go', text: T('save'), disabled: unsaid }, reason: unsaid ? T('chk_rule_unsaid') : '' }),
      });
    },
    _checkEditMove(i, by) {
      const d = this._chkEdit;
      if (!d) return;
      this._checkEditRead();
      const st = d.c.steps, j = i + by;
      if (j < 0 || j >= st.length) return;
      [st[i], st[j]] = [st[j], st[i]];
      this._checkEditDraw();
    },
    _checkEditDrop(what, i) {
      const d = this._chkEdit;
      if (!d || (d.c[what].length < 2 && !d.fn)) return;
      this._checkEditRead();
      d.c[what].splice(i, 1);
      this._checkEditDraw();
    },
    // (0.39.0b3) the row that adds an expectation: for "ends with its", the attributes of the thing picked, in place
    _checkAddSync() {
      const d = this._chkEdit, m = this._$.modal, sel = m.querySelector('select[name="ckxa"]');
      if (!d || !sel) return;
      const on = m.querySelector('select[name="ckxk"]').value === 'attr', id = m.querySelector('select[name="ckxid"]').value, was = sel.value, list = on ? this._ruleAttrs(d.c, id) : [];
      sel.innerHTML = list.map((a) => `<option value="${esc(a)}"${a === was ? ' selected' : ''}>${esc(this._subjName(id, a).slice(this._checkName(id).length + 1))}</option>`).join('');
      sel.hidden = !on;
      const inp = m.querySelector('input[name="ckxs"]'), word = on ? T('chk_e_value_of') : T('chk_e_state');
      if (inp) { inp.placeholder = word; inp.setAttribute('aria-label', word); }
    },
    _checkEditAdd() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      this._checkEditRead();
      const k = m.querySelector('select[name="ckxk"]').value, id = m.querySelector('select[name="ckxid"]').value, st = m.querySelector('input[name="ckxs"]').value.trim();
      if (!id) return;
      const attr = k === 'attr' ? m.querySelector('select[name="ckxa"]').value : '';
      if (k === 'attr' && !attr) { m.querySelector('.dval').textContent = T('chk_e_need_attr'); return; }
      if ((k === 'state' || k === 'attr') && !st) { m.querySelector('.dval').textContent = T('chk_e_need_state'); return; }
      if (k !== 'state' && k !== 'attr' && !/^(automation|script)\./.test(id)) { m.querySelector('.dval').textContent = T('chk_e_need_run'); return; }
      d.c.expect.push(k === 'state' ? { k, id, state: st } : k === 'attr' ? { k, id, attr, state: attrStr(st) } : { k, id });
      this._checkEditDraw();
    },
    _checkEditGo() {
      const d = this._chkEdit, m = this._$.modal;
      if (!d) return;
      this._checkEditRead();
      if (d.c.expect.some((x) => this._ruleUnsaid(x))) { m.querySelector('.dval').textContent = T('chk_rule_unsaid'); return; }
      if (d.c.expect.some((x) => isRule(x) && x.id === x.other && (x.attr || '') === (x.otherAttr || ''))) { m.querySelector('.dval').textContent = T('chk_rule_same'); return; }
      // (0.39.0b3) a value left empty (an attribute's, typed): said, not dropped with the rule
      if (d.c.expect.some((x) => isRule(x) && !cleanRule(x))) { m.querySelector('.dval').textContent = T('chk_rule_need'); const e = [...m.querySelectorAll('input.ckval')].find((q) => !q.value.trim()); if (e) e.focus(); return; }
      // (0.39.0b3) a number that can't be taken as typed: nothing is saved until it is put right where it stands
      if ([...d.bad.keys()].some((k) => d.c.expect.includes(k) || d.c.steps.includes(k))) {
        this._checkNumMarks();
        m.querySelector('.dval').textContent = T('num_bad_fix');
        const first = m.querySelector('input[aria-invalid="true"]'); if (first) { first.focus(); first.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      // (0.39.0b3) saved elsewhere since it was opened: not saved over, and what is written here is kept
      const newer = this._checkEditNewer(d);
      if (newer) { d.newer = newer; this._checkEditDraw(); const b = m.querySelector('[data-act="chk-edit-theirs"]'), n = m.querySelector('.cknewer'); if (b) b.focus(); if (n) n.scrollIntoView({ block: 'nearest' }); return; }
      if (d.fn) {
        const label = this._data.ui.current, rules = d.c.expect.map(cleanRule).filter(Boolean), seen = new Set();
        this._chkEdit = null;
        this._closeModal();
        this._toast(P('rules_saved', rules.length));
        this._rulesChanged(label, rules.filter((x) => { const k = canon(x); if (seen.has(k)) return false; seen.add(k); return true; }));
        return;
      }
      const c = cleanCheck(Object.assign({}, d.c, { name: (d.c.name || '').trim() || T('chk_default') }));
      if (!c) { m.querySelector('.dval').textContent = T('chk_cant'); return; }
      // (what a newer board expects of it isn't cut: it goes back as it is with the check. It couldn't be saved at all)
      if (c.cut && !(c.cut.join() === 'unknown' && this._sync.later(this._data.ui.current, d.id))) { m.querySelector('.dval').textContent = T('chk_too_big', { what: c.cut.join(', ') }); return; }
      const label = this._data.ui.current, list = this._checksOf(label);
      // (one deleted meanwhile, saved all the same: a new check, with what was written here)
      if (!list.some((x) => x.id === d.id)) Object.assign(c, { id: uid() });
      this._setChecks(label, list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? c : x)) : list.concat([c]));
      const r = this._checkRes.get(label); if (r) r.res.delete(d.id);
      this._chkEdit = null;
      this._save();
      this._closeModal();
      this._toast(T('chk_edited', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    // ---- sharing one (0.11.2): as text to copy, and back in from text (cleanCheck takes what's safe of it)
    _checkExport(id) {
      const c = this._checksOf(this._data.ui.current).find((x) => x.id === id);
      if (!c) return;
      const out = Object.assign({ functions_board_check: 1 }, c);
      delete out.id;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#saved-checks',
        cls: 'ckdlg', icon: 'mdi:export', title: T('chk_export_h', { name: esc(c.name) }), lead: T('chk_export_lead'),
        body: ''
          + `<textarea class="ckjson" readonly rows="12" aria-label="${esc(T('chk_export_h', { name: c.name }))}">${esc(JSON.stringify(out, null, 2))}</textarea>`
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'close', primary: { act: 'chk-copy', text: T('chk_copy') } }),
      });
      const t = m.querySelector('textarea'); if (t) { t.focus(); t.select(); }
    },
    async _checkCopy() {
      const m = this._$.modal, t = m.querySelector('textarea.ckjson');
      if (!t) return;
      try { await navigator.clipboard.writeText(t.value); m.querySelector('.dval').textContent = T('chk_copied'); }
      catch (e) { t.focus(); t.select(); m.querySelector('.dval').textContent = T('chk_copy_by_hand'); }
    },
    _checkImportDlg() {
      if (this._ver) return;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#saved-checks',
        cls: 'ckdlg', icon: 'mdi:import', title: T('chk_import_h'), lead: T('chk_import_lead'),
        body: ''
          + `<textarea class="ckjson" rows="12" aria-label="${esc(T('chk_import_h'))}" placeholder="{ &quot;functions_board_check&quot;: 1, … }"></textarea>`
          + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-import-go', text: T('chk_import_b') } }),
      });
      const t = m.querySelector('textarea'); if (t) t.focus();
    },
    _checkImportGo() {
      const m = this._$.modal, t = m.querySelector('textarea.ckjson'), say = (x) => { m.querySelector('.dval').textContent = x; };
      if (!t) return;
      let o;
      try { o = JSON.parse(t.value); } catch (e) { say(T('chk_import_bad')); return; }
      if (!o || typeof o !== 'object' || o.functions_board_check !== 1) { say(T('chk_import_bad')); return; }
      // (held to what this board knows: a part of it from a newer board is said, not dropped)
      const c = cleanCheck(Object.assign({}, o, { id: uid() }), { stored: true });
      if (!c) { say(T('chk_cant')); return; }
      if (c.cut && c.cut.includes('unknown')) { say(T('chk_import_newer')); return; }
      if (c.cut) { say(T('chk_too_big', { what: c.cut.join(', ') })); return; }
      const label = this._data.ui.current;
      this._setChecks(label, this._checksOf(label).concat([c]));
      this._save();
      this._closeModal();
      this._toast(T('chk_imported', { name: c.name }));
      this._renderChecks();
      this._runChecks(label, [c.id], true);
    },
    // replay checks on the function's current configs; results kept until the configs change. given: the configs
    // the scan already read (another function's)
    async _runChecks(label, ids, force, given) {
      // (0.36.4, D28) → { n, done, failed, unsure }: how many it was asked to replay and how many it did, from this
      // replay's own results (a caller counting a whole run needs to know what didn't run)
      const list = this._checksOf(label).filter((c) => !ids || ids.includes(c.id));
      const sum = (rec) => { const xs = list.map((c) => rec && rec.res.get(c.id)).filter(Boolean); return { n: list.length, done: xs.length, failed: xs.filter((x) => !x.ok && !x.unsure).length, unsure: xs.filter((x) => !x.ok && x.unsure).length }; };
      if (!list.length || this._ver) return { n: list.length, done: 0, failed: 0, unsure: 0 };
      const gen = this._cfgGen || 0, have = this._checkRes.get(label);
      if (!force && have && have.gen === gen && list.every((c) => have.res.has(c.id))) return sum(have);
      const run = await this._checksWith(label, list, given);
      const rec = have && have.gen === gen ? have : { gen, res: new Map() };
      for (let idx = 0; idx < list.length; idx++) {
        const c = list[idx];
        try {
          const held = this._checkHeld(label, c), r = await runCheck(held, await run.of(run.items[idx]));
          rec.res.set(c.id, { ok: r.ok, unsure: r.unsure, res: r.res, exp: held.expect, uncap: (r.gaps || []).some((x) => x.why === 'uncaptured'), going: [...new Set((r.going || []).map((x) => x.key))] });
        }
        catch (e) { rec.res.set(c.id, { ok: false, unsure: errText(e), res: [] }); }
      }
      rec.at = Date.now();
      this._checkRes.set(label, rec);
      // (0.39.0) in History too, when it says something new
      this._flChecks(label, this._checksOf(label), rec.res, (c, r) => { const i = r.res.findIndex((x) => !x.ok); return i < 0 ? '' : unhtml(this._expText((r.exp || c.expect)[i], r.res[i].got, r.res[i])); });
      this._applyCheckProblems(label);
      if (this._sbx && this._sbx.label === label) this._renderChecks();
      else this._checksDraw();
      return sum(rec);
    },
    // what a function's checks run with (runCheck's o), read once for all of them: { items: each check's automations and
    // scripts [{ id, cfg }], of(items) → o for those }. (Apart since the comparison of an edit runs them too, on two versions)
    // also: configs that run besides ([{ id, cfg }]: an edit's)
    async _checksWith(label, list, given, also = []) {
      const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).filter((e) => /^(automation|script)\./.test(e));
      const cfgOf = new Map((given || []).map((x) => [x.id, x.cfg]));
      const itemsFor = async (c) => {
        const ids = [...new Set(members.concat(c.items || []))];
        const cfgs = await Promise.all(ids.map((e) => (cfgOf.has(e) ? cfgOf.get(e) : this._fetchConfig(e))));
        return ids.map((e, i) => ({ id: e, cfg: cfgs[i] })).filter((x) => x.cfg);
      };
      const itemsList = await Promise.all(list.map((c) => itemsFor(c)));
      const seenItems = new Map();
      itemsList.forEach((items) => items.forEach((x) => { if (!seenItems.has(x.id)) seenItems.set(x.id, x.cfg); }));
      const known = (x) => this._known(x);
      const allRefs = [...seenItems.entries(), ...also.filter((x) => x.cfg).map((x) => [x.id, x.cfg])].flatMap(([id, cfg]) => analyze(cfg, id.startsWith('script.'), known).refs);
      await this._reachPrep(allRefs);
      const resolve = (ref) => { if (ref.startsWith('device:')) return this._ents.filter((e) => e.device_id === ref.slice(7)).map((e) => e.entity_id); const t = this._tgt.get(ref); return t ? t.entities : []; };
      const candIds = new Set(this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id));
      allRefs.forEach((r) => { if (EXACT_RE.test(r.ref)) candIds.add(r.ref); this._reached(r).forEach((x) => candIds.add(x)); });
      list.forEach((c) => {
        Object.keys(c.start || {}).forEach((k) => { if (EXACT_RE.test(k)) candIds.add(k); });
        (c.expect || []).forEach((x) => { if (x) [x.id, x.other].forEach((id) => { if (EXACT_RE.test(id || '')) candIds.add(id); }); });
      });
      const o = { states: this._hass.states, tz: this._hass.config && this._hass.config.time_zone, haVersion: this._hass.config && this._hass.config.version, tpl: (t, v, e, o) => this._sbxTpl(t, v, e, o), resolve,
        fetch: (id) => this._fetchConfig(id), name: (id) => this._boxName(id), condText: (c) => condText(c, (x) => this._boxName(x)),
        entityOf: (x) => this._entOfReg(x), scene: (id) => this._sceneCfg(id), derived: await this._followRules([...candIds].map((k) => [k, { kind: 'member' }]), this._hass.states) };
      const of = async (items) => { const cfgs = items.map((x) => x.cfg); return Object.assign({ items, devMqtt: (await this._devTrigs(this._devIdsIn(cfgs, true), true)).mqtt, zwave: await this._zwFor(this._zwDevIds(cfgs)), devOf: (e) => this._devOfEnt(e) }, o); };
      return { items: itemsList, of };
    },
    _checkProblems(label) {
      const r = this._checkRes.get(label), out = [];
      if (!r) return out;
      this._checksOf(label).forEach((c) => {
        const x = r.res.get(c.id);
        if (!x || x.ok) return;
        if (x.unsure) { out.push({ sev: 'warn', kind: 'c_unsure', ref: 'check:' + c.id, by: [], name: c.name, detail: x.unsure, uncap: !!x.uncap }); return; }
        const i = x.res.findIndex((y) => !y.ok);
        out.push({ sev: 'error', kind: 'c_failed', ref: 'check:' + c.id, by: [], name: c.name, detail: i >= 0 ? unhtml(this._expText((x.exp || c.expect)[i], x.res[i].got, x.res[i])) : '' });
      });
      return out;
    },
    _applyCheckProblems(label) {
      const m = this._model;
      if (!m || m.label !== label || this._ver) return;
      const all = (m.problems || []).concat(m.dismissed || [], m.ignored || []).filter((p) => !/^c_/.test(p.kind)).concat(this._checkProblems(label))
        .sort((x, y) => (x.sev === y.sev ? 0 : x.sev === 'error' ? -1 : 1));
      // checks' results are only known once they've run; quiet-automation dismissals (q|) stay until undone
      const sp = this._splitProbs(label, all, (k) => !k.startsWith('q|') && this._checkCovered(label, k));
      m.problems = sp.shown; m.dismissed = sp.hidden; m.ignored = sp.ignored || [];
      this._noteProblems(label, m.problems);
      this._renderHeader();
      if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(!!this._dw.state.dismissed);
      // (0.37.0) the count on the function's Problems tab follows, whichever of its tabs shows
      else this._inspFnRefresh();
    },
    // a check played in the sandbox, step by step on the board: its states, its clock, its steps, its answers
    // a check's steps played in the sandbox, one after the other. pause: with a moment between them, to be watched.
    // → the check, or null when the sandbox was left before the end
    // (id: a saved check's, or a check itself that isn't saved: a variation of one)
    async _checkPlay(id, pause) {
      const label = this._data.ui.current, c = id && typeof id === 'object' ? id : this._checksOf(label).find((x) => x.id === id);
      if (!c || !this._model) return null;
      if (this._sbxOn()) this._closeDrawer();
      await this._openSandbox({ check: c });
      for (const s of c.steps) {
        if (!this._sbxOn()) return null;
        const g = this._sbx;
        await this._sbxDo((e) => { this._sbxRec(s); return sbxDoStep(e, s); });
        if (this._sbx !== g) return null;
        if (pause && !(await this._clock.sleep(pause))) return null;
      }
      return this._sbxOn() ? c : null;
    },
    // (0.39.0b8) recorded again, as "can't say" asks for: its steps played on a sandbox that captures all they read, then saved
    // over it, what it expects kept (what this run came to besides is offered)
    async _checkAgain(id) {
      const c = await this._checkPlay(id, 0);
      if (c && this._sbxOn()) this._checkSaveDlg(c);
    },
    async _checkReplay(id) {
      const c = await this._checkPlay(id, 300);
      if (c) this._toast(T('chk_replayed', { name: c.name }));
    },
    // (0.39.0b3) from a check into Explore: its steps are played, and the look starts from where they leave the home
    // ("Start from: the things done here"), so what is found is found from a scenario already known
    async _checkExplore(id) {
      if (!(await this._checkPlay(id, 0))) return;
      Object.assign(this._sbx, { exFrom: 'here', ex: null });
      await this._sbxExOpen();
    },

    /* ---------- problems (0.9.0) ---------- */
    _probCtx(label) {
      // no label: automations outside any function (Home health), with no layout of their own
      const svcs = this._hass.services || {};
      return {
        state: (id) => this._hass.states[id], ent: (id) => this._entMap.get(id), dev: (id) => this._devMap.get(id),
        area: (id) => this._areaMap && this._areaMap.get(id), floor: (id) => this._floorMap && this._floorMap.get(id), label: (id) => this._labelMap.get(id),
        service: (d, s) => !!(svcs[d] && svcs[d][s]), paused: !!label && this._pauseOf(label).paused,
      };
    },
    // a function's problems, without the ones dismissed; keeps the dismissals' bookkeeping (and saves it)
    _splitProbs(label, problems, covers) {
      // (0.39.0) two automations meant to pull one thing two ways: said of the home, not of this function
      const meant = problems.filter((p) => p.conf && this._cflMeant(p.conf)), rest = meant.length ? problems.filter((p) => !meant.includes(p)) : problems;
      const L = this._liveLayout(label);
      if (!(L.dismissed || []).length) return { shown: rest, hidden: meant, ignored: [] };
      const r = splitDismissed(rest, L.dismissed, Date.now(), covers);
      if (r.changed) { L.dismissed = r.dismissed; this._save(); }
      return Object.assign({}, r, { hidden: r.hidden.concat(meant) });
    },
    // how: 'off' dismisses, 'back' brings back, 'ever' ignores for good (0.11.1), 'unever' makes every one ignored for
    // good a plain dismissal again (k unused)
    _probDismiss(k, how) {
      const m = this._model, label = this._data.ui.current;
      if (!m || m.label !== label || this._ver) return;
      const L = this._liveLayout(label), all = (m.problems || []).concat(m.dismissed || [], m.ignored || []), p = all.find((x) => probKey(x) === k);
      const was = (L.dismissed || []).find((d) => d.k === k);
      if (how === 'unever') L.dismissed = (L.dismissed || []).map((d) => (d.ever ? { k: d.k, at: d.at } : d));
      else {
        L.dismissed = (L.dismissed || []).filter((d) => d.k !== k);
        if (how === 'off') L.dismissed.push({ k, at: Date.now() });
        if (how === 'ever') L.dismissed.push({ k, at: Date.now(), ever: true });
      }
      this._save();
      const sp = this._splitProbs(label, all, () => false);
      m.problems = sp.shown; m.dismissed = sp.hidden; m.ignored = sp.ignored;
      markProblems(m.nodes, m.edges, m.problems);
      this._noteProblems(label, m.problems);
      this._renderHeader();
      this._render();
      this._drawEdges();
      if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(this._dw.state.dismissed && m.dismissed.length > 0);
      if (this._sbxOn()) this._renderSbx();
      const undo = [{ text: T('undo'), fn: () => this._probDismiss(k, was ? (was.ever ? 'ever' : 'off') : 'back') }];
      if (how === 'off' && p) this._toast(T('prob_dismissed_toast'), undo);
      if (how === 'ever') this._toast(T('prob_ignored_toast'), undo);
    },
    // what the problems of a function's boxes depend on in Home Assistant's states (0.10.0): which are missing,
    // unavailable, or automations turned off (an automation turned off since the board was built is a warning)
    _probSig(m, states) {
      return [...m.nodes.keys()].filter((k) => !k.includes(':')).map((k) => { const st = states[k]; return !st ? k + '=-' : st.state === 'unavailable' ? k + '=u' : k.startsWith('automation.') && st.state === 'off' ? k + '=o' : ''; }).filter(Boolean).join('|');
    },
    // the list's count for a function: { e, w } (errors, warnings), once counted
    // (0.39.0) what is not as usual counts with what is worth a look, wherever a function's problems are counted
    _probCount(label) {
      const p = this._probs.get(label), l = this._earlyList(label).length;
      return p || l ? { e: p ? p.e : 0, w: (p ? p.w : 0) + l } : null;
    },
    _noteProblems(label, problems) {
      // (0.39.0) what is not as usual counts with them: asked for when a function's problems are first known (one question, kept)
      this._earlyPrime();
      const e = problems.filter((p) => p.sev === 'error').length, w = problems.length - e, was = this._probs.get(label);
      this._probs.set(label, { e, w });
      if (!was || was.e !== e || was.w !== w) this._renderList();
    },
    // every function on the board, in the background: the counts on the list (configs come from the cache)
    async _scanProblems() {
      if (!this._data || !this._hass || this._probScanning || !this._ents || !this._haRunning()) return;
      this._probScanning = true;
      try {
        const known = (x) => this._known(x);
        for (const label of this._data.functions.slice()) {
          if (this._model && this._model.label === label && !this._ver) { this._noteProblems(label, this._model.problems || []); continue; }
          const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id);
          const devs = this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id);
          const logic = members.filter((e) => /^(automation|script)\./.test(e));
          // (0.38.0rc20) what Home Assistant has now, never a version's whose tab is open (the counts are the home's)
          const cfgs = await Promise.all(logic.map((e) => this._liveConfig(e)));
          // the open function's own result is newer than anything read before it was built
          if (this._model && this._model.label === label && !this._ver) { this._noteProblems(label, this._model.problems || []); continue; }
          const items = logic.map((e, i) => ({ key: e, refs: cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known).refs : [], both: bothWays(cfgs[i]) }));
          const base = findProblems(items, members.concat(devs), this._probCtx(label)).concat(this._fnConflicts(logic, items.map((x) => x.refs), cfgs));
          if (this._checksOf(label).length) await this._runChecks(label, null, false, logic.map((e, i) => ({ id: e, cfg: cfgs[i] })).filter((x) => x.cfg));
          this._noteProblems(label, this._splitProbs(label, base.concat(this._checkProblems(label)), (k) => !k.startsWith('q|') && this._checkCovered(label, k)).shown);
          // (a turn for the page between functions; a board taken off the page stops counting)
          if (!(await this._clock.sleep(0))) return;
        }
      } catch (e) { /* the counts stay as they were */ } finally { this._probScanning = false; }
    },
    _probBadge(c) {
      if (!c.e && !c.w) return '';
      const say = c.e ? P('prob_n_errors', c.e) + (c.w ? ' · ' + P('prob_n_warnings', c.w) : '') : P('prob_n_warnings', c.w);
      return `<span class="pbadge p-${c.e ? 'error' : 'warn'}" title="${esc(say)}"><span aria-hidden="true">${c.e || c.w}</span><span class="srt">${esc(say)}</span></span>`;
    },
    _quietDays() {
      const v = this._data && this._data.ui && this._data.ui.quietDays;
      return QUIET_DAYS.includes(v) ? v : 30;
    },
    _setQuietDays(days) {
      if (!this._data) return;
      this._data.ui.quietDays = QUIET_DAYS.includes(days) ? days : 30;
      this._save();
      this._renderHeader();
      if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(!!this._dw.state.dismissed);
    },
    async _quietTurnOff(key) {
      const nm = this._nameOf(key), rec = this._rec();
      // Undo puts it back as it was (0.16.1; 0.22.0: recorded by the gateway; 0.22.2: an undo step, checked first)
      const refresh = () => this._clock.after('quiet-refresh', 400, () => {
        this._renderHeader();
        if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(!!this._dw.state.dismissed);
      });
      let err = null;
      try { await rec.service('automation', 'turn_off', {}, { entity_id: key }); } catch (e) { err = e; }
      // (0.37.1, N29, N30) a step whenever it was, or may have been, turned off: also when no answer came
      const kept = this._keep(rec, { label: this._data.ui.current, text: T('pq_off_step', { name: nm }), onUndo: refresh, onRedo: refresh });
      const undo = kept ? [{ text: T('undo'), fn: this._undoLast() }] : undefined;
      if (err) this._toast(T('pq_off_err', { name: nm, e: errText(err) }), undo);
      else if (this._isOn(key)) this._toast(T('pq_off_not', { name: nm }), undo);
      else this._toast(T('pq_off_done', { name: nm }), undo);
      refresh();
    },
    _probChip() {
      const label = this._data && this._data.ui.current;
      const m = this._model && this._model.label === label ? this._model : null, ps = (m && m.problems) || [], ds = (m && m.dismissed) || [];
      const e = ps.filter((p) => p.sev === 'error').length;
      const en = m && !this._ver ? this._earlyList(label).length : 0, dn = ds.length;
      return (ps.length ? `<button class="pchip p-${e ? 'error' : 'warn'}" data-act="problems" title="${T('prob_chip_t')}"><ha-icon icon="${e ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon>${P('prob_n', ps.length)}</button>` : '')
        + (en ? `<button class="pqchip pechip" data-act="problems" title="${T('early_chip_t')}"><ha-icon icon="mdi:pulse"></ha-icon>${P('early_chip', en)}</button>` : '')
        + (dn ? `<button class="pdchip" data-act="pdis-list" title="${T('prob_dismissed_t')}"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${P('prob_dismissed_n', dn)}</button>` : '');
    },
    _probWhat(ref) {
      if (ref.startsWith('device:')) { const d = this._devMap.get(ref.slice(7)); return d ? d.name_by_user || d.name || ref.slice(7) : ref.slice(7); }
      if (TGT_RE.test(ref)) return ref.slice(ref.indexOf(':') + 1);
      return EXACT_RE.test(ref) ? this._nameOf(ref) + (this._nameOf(ref) !== ref ? ` (${ref})` : '') : ref;
    },
    _probText(p) {
      const what = esc(this._probWhat(p.ref));
      switch (p.kind) {
        case 'e_missing': return T('prob_e_missing', { what });
        case 'e_notloaded': return T('prob_e_notloaded', { what });
        case 'e_disabled': return T('prob_e_disabled', { what });
        case 'e_unavail': return T('prob_e_unavail', { what });
        case 'd_missing': return T('prob_d_missing', { what });
        case 'd_disabled': return T('prob_d_disabled', { what });
        case 't_missing': return T('prob_t_missing', { what });
        case 't_both': return T('prob_t_both', { what, ent: esc((p.ents || []).map((x) => this._nameOf(x)).join(', ')), from: esc((p.from || []).join(', ')) });
        case 's_missing': return T('prob_s_missing', { what });
        case 'm_broken': return T('prob_m_broken', { what });
        case 'm_off': return T('prob_m_off', { what });
        case 'c_failed': return T('prob_c_failed', { name: esc(p.name), what: esc(p.detail) });
        case 'c_unsure': return T('prob_c_unsure', { name: esc(p.name), what: esc(p.detail) });
        case 'x_conflict': return this._conflictText(p.conf);
        default: return what;
      }
    },
    // two automations commanding one entity opposite ways from the same cause, in words (0.25.0)
    _conflictText(c) {
      const nm = (k) => esc(this._nameOf(k)), what = esc(this._probWhat(c.entity));
      const does = (x) => (c.how === 'values' ? T('conf_sets', { v: esc(this._fmtState(c.entity, x.value)) }) : esc(this._svcWord(x.svc)));
      return T('prob_x_conflict', { what, a: nm(c.a.who), b: nm(c.b.who), da: does(c.a), db: does(c.b), cause: esc(this._causesText(c)) });
    },
    // everything two automations both start from, said together (0.39.0b3: a pair can share more than one start)
    _causesText(c) { return (c.causes && c.causes.length ? c.causes : [{ key: c.cause, to: c.to }]).map((x) => this._causeText(x.key, x.to)).join(T('conf_and_when')); },
    // what two automations both start from: "Motion changes to Detected", "the door_bell event", "07:00"
    _causeText(key, to) {
      if (key.startsWith('time@')) return T('conf_at', { t: key.slice(5) });
      if (key.startsWith('event:')) return T('conf_event', { ev: key.slice(6) });
      const name = this._nameOf(key);
      return to && to.length ? T('conf_to', { name, to: to.map((s) => this._fmtState(key, s)).join(T('or_sep')) }) : T('conf_changes', { name });
    },
    // a service as a few words: turn_off → "turns it off"
    _svcWord(svc) {
      const w = { turn_on: T('conf_on'), turn_off: T('conf_off'), open_cover: T('conf_open'), open_valve: T('conf_open'), close_cover: T('conf_close'), close_valve: T('conf_close'), lock: T('conf_lock'), unlock: T('conf_unlock'), alarm_disarm: T('conf_disarm') };
      return w[svc] || (svc.startsWith('alarm_arm') ? T('conf_arm') : svc.replace(/_/g, ' '));
    },
    _probTitle(key) {
      const ps = ((this._model && this._model.problems) || []).filter((p) => p.ref === key || p.by.includes(key));
      return ps.map((p) => unhtml(this._probText(p))).join('\n');
    },
    // a problem's ⋯: the rest of its actions, as its row made them
    _probMoreMenu(el) {
      const items = (this._probMore && this._probMore.get(el.dataset.k)) || [];
      if (items.length) this._menu(el, items.map((x) => ({ act: x.act, icon: x.icon, text: unhtml(x.text), data: x.data })));
    },
    // the problems drawer; dismissed: the ones dismissed instead
    _openProblems(dismissed) {
      const label = this._data.ui.current;
      if (!label || !this._model) return;
      this._capture = null;
      this._dw.open('problems', { dismissed: !!dismissed });
      const d = this._$.drawer, ps = (dismissed ? this._model.dismissed : this._model.problems) || [], ds = this._model.dismissed || [];
      d.hidden = false;
      const plain = (k) => (this._model.nodes.has(k) ? this._model.nodes.get(k).name : this._nameOf(k)), nm = (k) => esc(plain(k));
      const canReplace = (p) => ['e_missing', 'e_notloaded', 'e_disabled', 'e_unavail', 'm_broken', 'd_missing', 'd_disabled'].includes(p.kind);
      // each problem a row (lib/kit.js): what's wrong and where; two actions in sight (its fix, or Show, and Dismiss or
      // Restore), the rest in its ⋯ menu (0.21.0: up to five chips on two lines before)
      this._probMore = new Map();
      const mk = (base, icon, text, data, extra = {}) => Object.assign(base, { icon, text, data }, extra);
      const b2 = (x) => btn({ kind: 'text', act: x.act, icon: x.icon, text: x.text, data: x.data, title: x.title, label: x.label });
      const moreBtn = (k, what, all) => (all.length ? btn({ kind: 'icon', act: 'prob-more', icon: 'mdi:dots-vertical', data: { k }, label: T('prob_more_a', { what }) }) : '');
      const probRow = (p) => {
        const showKey = this._model.nodes.has(p.ref) ? p.ref : (p.kind === 's_missing' && this._model.nodes.has('svc:' + p.ref) ? 'svc:' + p.ref : null);
        const k = probKey(p), what = unhtml(this._probText(p)), all = [];
        if (!this._ver && canReplace(p)) all.push(mk({ act: 'prob-replace' }, 'mdi:swap-horizontal-bold', T('rep_btn'), { ref: p.ref }, { title: T('rep_prob_t') }));
        p.by.filter((b) => /^(automation|script)\./.test(b)).forEach((b) => all.push(mk({ act: 'prob-open' }, 'mdi:pencil-outline', T('prob_edit', { name: plain(b) }), { key: b })));
        if (p.uncap) all.push(mk({ act: 'chk-again' }, 'mdi:record-circle-outline', T('chk_again'), { id: p.ref.slice(6) }, { title: T('chk_again_t') }));
        if (/^c_/.test(p.kind)) all.push(mk({ act: 'chk-replay' }, 'mdi:flask-outline', T('chk_replay'), { id: p.ref.slice(6) }));
        if (!p.by.length && /^(automation|script)\./.test(p.ref)) all.push(mk({ act: 'prob-open' }, 'mdi:pencil-outline', T('prob_edit', { name: plain(p.ref) }), { key: p.ref }));
        const show = showKey ? mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: showKey }) : null;
        const first = p.conf ? null : all.length ? all.shift() : show;
        if (show && first !== show) all.unshift(show);
        const dis = this._ver ? null : dismissed ? mk({ act: 'pdis-back' }, 'mdi:eye-outline', T('prob_undismiss'), { k }, { label: T('prob_undismiss_a', { what }) })
          : mk({ act: 'pdis' }, 'mdi:eye-off-outline', T('prob_dismiss'), { k }, { title: T('prob_dismiss_t'), label: T('prob_dismiss_a', { what }) });
        if (!this._ver && !p.conf) all.push(mk({ act: 'pdis-ever' }, 'mdi:cancel', T('prob_ignore'), { k }, { title: T('prob_ignore_t') }));
        this._probMore.set(k, all);
        return row({
          key: 'p-' + k, cls: `prow p-${p.sev}`, lead: `<ha-icon icon="${p.sev === 'error' ? 'mdi:alert-circle' : 'mdi:alert'}"></ha-icon>`,
          title: `<span class="ptxt">${p.conf ? this._cflTag(p.conf) + ' ' : ''}${this._probText(p)}</span>`,
          sub: (p.conf && this._cflMeant(p.conf) ? `<span class="cflm">${esc(this._cflMeantText(this._cflMeant(p.conf)))}</span> ` : '') + (p.by.length ? `<span class="pby">${T('prob_in')} ${p.by.map((b) => `<button class="lnk" data-act="prob-go" data-key="${esc(b)}">${nm(b)}</button>`).join(', ')}</span>` : ''),
          // (one dismissed here before there was a word for the home is still brought back here)
          actions: p.conf && !this._ver && (!dismissed || this._cflMeant(p.conf)) ? this._cflActs(p.conf) : [first, dis].filter(Boolean).map(b2), more: moreBtn(k, what, all),
        });
      };
      const nev = this._ver ? 0 : (this._layout(label).dismissed || []).filter((x) => x.ever).length;
      const disCount = ds.length;
      const other = (dismissed ? `<button class="lnk" data-act="problems">${T('prob_back')}</button>`
        : disCount ? `<button class="lnk" data-act="pdis-list">${P('prob_dismissed_n', disCount)}</button>` : '')
        + (nev ? `<span class="pever">${P('prob_ignored_n', nev)} · <button class="lnk" data-act="pdis-unever" title="${T('prob_unignore_t')}">${T('prob_unignore')}</button></span>` : '');
      // (0.37.0) its templates that haven't been true in a while (Home health's, read in the background when not known)
      const trueSec = !dismissed && !this._ver ? this._hhTrueProbHtml(label) : '';
      if (!dismissed && !this._ver) this._hhTruePrime();
      // (0.39.0) its automations that stopped, that nothing gets through, or that are slower than their own usual
      const earlySec = !dismissed && !this._ver ? this._earlyHtml(label) : '';
      if (!dismissed && !this._ver) this._earlyPrime();
      // (0.38.0) its parked pieces: what its active version doesn't have (the integration's list, read in the background)
      const parkSec = !dismissed && !this._ver ? this._parkedProbHtml(label) : '';
      if (!dismissed && !this._ver) this._parkedPrime();
      const emptyMsg = dismissed ? `<div class="muted pad">${T('prob_none_dismissed')}</div>` : `<div class="muted pad">${earlySec ? T('prob_none_but') : T('prob_none')}</div>`;
      const home = !dismissed && !this._ver ? `<div class="pother"><button class="lnk" data-act="hh-open"><ha-icon icon="mdi:heart-pulse"></ha-icon>${T('prob_home_health')}</button></div>` : '';
      // (0.37.0) Problems is a tab of the function's own panel, under the function's name
      this._put(d, `<div class="dhead"><span class="dtitle">${dismissed ? T('prob_dismissed_title', { fnName: esc(this._fnName(label)) }) : esc(this._fnName(label))}</span>${helpBtn('problems', T('prob_chip_h'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspFnBarHtml('problems')
        + `<div class="probs">${lead(dismissed ? T('prob_dismissed_note') : T('prob_note'), { phone: this._compact, full: !ps.length, cls: 'vnote' })}${ps.length ? ps.map(probRow).join('') : emptyMsg}${other ? `<div class="pother">${other}</div>` : ''}${earlySec}${trueSec}${parkSec}${home}</div>`);
      this._fitLitbar && this._fitLitbar();
    },

};
