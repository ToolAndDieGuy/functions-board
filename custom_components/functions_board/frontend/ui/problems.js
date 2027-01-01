import { asKept, startAgain, hearRule, saysOfKept, runEvidence, analyze, bothWays, btn, canon, canReplace, checkOver, checkStart, cleanCheck, cleanRule, condText, dialog, dialogFoot, errText, esc, evid, EXACT_RE, expEnts, firstBad, field, findProblems, fmtDurLong, fold, FN_RULES_ID, fnRulesRecord, helpBtn, howStands, isRule, markProblems, overSaid, P, probKey, QUIET_DAYS, result, row, runCheck, sbxGoing, sbxDoStep, sbxPressIn, sbxZwLabel, section, sameYear, shorten, sign, splitDismissed, T, TGT_RE, timeText, dayText, uid, unhtml, CHECK_WAIT_MAX, Confirms, typedNumber, attrStr, leftBy, outcomeExpect, endOf, lead } from '../lib/index.js';

// an answer the integration doesn't take, being of how things no longer are: run again after so long, three times as long each time, so often at most
const LEFT_MS = 1500, LEFT_MAX = 4;

export const problemsPart = {
    /* ======================================================================================================
       part: problems: problems and saved checks: counting, the drawer, dismissing, replaying checks Owns _probs,
       _chkConfs, _probScanning, _chkEdit, _chkDraft, _chkImport (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        // a rule's entity picked: its own states to choose from
        change: (t) => { if (t.name === 'ckxk' || t.name === 'ckxid') { this._checkAddSync(); return true; } if (!t.dataset || (t.dataset.ckr == null && !(t.dataset.ckst != null && t.type === 'number'))) return false; if (t.dataset.ckr == null) this._checkNumMarks(true); else this._checkRulePick(t); return true; },
        // (0.39.0b10) as a rule's time is typed: what it comes to exactly at its edge, under it (what is wrong with it is said once it's left)
        input: (t) => { if (!t.dataset || t.dataset.ckr == null || t.dataset.f !== 'secs') return false; this._checkEdge(t); return true; },
        state: () => { this._probs = new Map(); this._chkConfs = new Map(); this._chkEdit = null; this._chkDraft = null; this._chkImport = null; },
        // problems and saved checks
        actions: {
          'chk-save': () => { this._checkSaveDlg(); },
          'chk-read': () => this._checksRead(),
          'chk-save-go': () => this._checkSaveGo(),
          'chk-save-over': () => this._checkSaveGo('over'),
          'chk-save-new': () => this._checkSaveGo('new'),
          'chk-run': (el) => { this._runChecks(this._data.ui.current, el.dataset.id ? [el.dataset.id] : null, true); },
          'chk-replay': (el) => { this._checkReplay(el.dataset.id, this._goFromHere(el)); },
          'chk-again': (el) => this._checkAgain(el.dataset.id, this._goFromHere(el)),
          'chk-explore-from': (el) => { this._ha.quiet(this._checkExplore(el.dataset.id, this._goFromHere(el)), 'the sandbox says what it couldn\'t do', null); },
          'chk-del': (el) => this._checkDel(el.dataset.id),
          'chk-edit': (el) => { this._checkEditDlg(el.dataset.id); },
          'chk-edit-go': () => this._checkEditGo(),
          'chk-edit-mine': () => this._checkEditMine(),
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
          'chk-import-go': () => this._checkImportGo(),
          'problems': (el) => { if (this._dw.state && this._dw.state.mode === 'problems' && !this._dw.state.dismissed && !el.closest('.drawer')) this._closeDrawer(); else this._openProblems(); },
          'pdis-list': (el) => { if (this._dw.state && this._dw.state.mode === 'problems' && this._dw.state.dismissed && !el.closest('.drawer')) this._closeDrawer(); else this._openProblems(true); },
          'prob-more': (el) => { this._probMoreMenu(el); },
          'pdis': (el) => { this._probDismiss(el.dataset.k, 'off'); },
          'pdis-back': (el) => { this._probDismiss(el.dataset.k, 'back'); },
          'pdis-ever': (el) => { this._probDismiss(el.dataset.k, 'ever'); },
          'pdis-unever': () => { this._probDismiss(null, 'unever'); },
          'prob-go': (el) => { const k = el.dataset.key; if (this._model && this._model.nodes.has(k)) { this._select(k); this._centerOn(k); } },
          'prob-open': (el) => { const n = this._model && this._model.nodes.get(el.dataset.key); if (n) this._openItem(n, false, this._goFromHere(el)); },
          'pquiet-days': (el) => { this._setQuietDays(+el.dataset.v); },
          'pquiet-off': (el) => this._quietTurnOff(el.dataset.key),
        },
        places: { problems: { mode: 'problems', open: () => this._openProblems(), find: (k) => [...this._$.drawer.querySelectorAll('.probs .prow')].find((x) => x.dataset.key === 'p-' + k) || null,
          note: (el) => { const r = el.closest('.prow'); return { word: T('go_back_probs'), at: { item: r ? r.dataset.key.slice(2) : '' } }; } } },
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
      // (0.39.0b10) what shows is drawn for this width: a page, and the sandbox, which has one side at a time on a narrow board
      this._pageRefresh();
      if (this._sbx) this._renderSbx();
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
    // what a check starts from, as it is kept (lib checkStart): everything that is needed to say what comes of it, and the function's own pieces and what they
    // point at. of: { states (the home as the run began), at (when that was), had (what the check it is a new recording of starts from), reads, items, expect }
    // → { start, unknown }
    _checkCapture(label, of) {
      const need = (of.reads || []).concat(of.expect.concat(this._fnRules(label).filter((x) => x.k !== 'times')).flatMap(expEnts)).filter((k) => !(of.items || []).includes(k));
      return checkStart(of.states, { at: of.at, had: of.had, need, more: (of.items || []).concat(this._model ? [...this._model.nodes.keys()] : []) });
    },
    _checkName(k) { return this._model && this._model.nodes.has(k) ? this._model.nodes.get(k).name : this._nameOf(k); },
    // (0.39.0b11) the automations and scripts a function's saved checks run to the end between them, as they came out here (a Set): of
    // those that could tell. null while one of them has no answer here
    _checksRun(label) { const res = this._checkResOf(label), l = this._checksOf(label).map((c) => res.get(c.id)); return l.every((x) => x && !x.kept) ? new Set(l.flatMap((x) => (howStands(x) === 'unsure' ? [] : x.ran || []))) : null; },
    // (0.39.0b11) which of what a check starts from its run went by: what it read and no step sets, what stays as it is first (an
    // "away" that is on is what the check is about; a lamp it turns on is off to start with)
    _checkFrom(c, r) {
      const eng = r.eng, set = new Set(c.steps.filter((s) => s.op === 'set').map((s) => s.id)), moved = new Set((r.log || []).filter((e) => e.kind === 'state').map((e) => e.key));
      const l = eng ? Object.keys(c.start).filter((k) => eng.reads.has(k) && !set.has(k) && !/^(automation|script)\./.test(k)) : [];
      return l.filter((k) => !moved.has(k)).concat(l.filter((k) => moved.has(k)));
    },
    // ... in words, with when it starts: "Starts Mon, Jan 12, 12:00 with Away: on". ids: _checkFrom's, or none known
    _checkFromSays(c, ids) {
      const o = { tz: this._hass.config && this._hass.config.time_zone }, when = `${dayText(c.at, Object.assign({ weekday: true, year: !sameYear(c.at, Date.now(), o) }, o))}, ${timeText(c.at, Object.assign({ secs: 'if' }, o))}`;
      const l = (ids || []).filter((k) => c.start[k]).map((k) => this._checkStSays(k, c.start[k].state));
      return l.length ? T('chk_from_with', { when, what: l.length > 5 ? T('and_more_2', { names: l.slice(0, 4).join(' \u00b7 '), n: l.length - 4 }) : l.join(' \u00b7 ') }) : T('chk_from', { when });
    },
    _checkStSays(k, state) { return `${this._checkName(k)}: ${this._stLow(k, state)}`; },
    // (0.39.2) a button's press sent over MQTT, in words: the device whose topic it is, or the topic while none is known to be, and how it was
    // pressed (feeds.js says which messages are one). null: any other message
    _mqttPress(topic, payload) {
      const what = sbxPressIn(topic, payload), d = what && this._devMap.get((this._src.get('mqtt:' + topic) || {}).device);
      return what && `${(d && (d.name_by_user || d.name)) || topic}: ${what}`;
    },
    // the message itself, beside a step that is said as a press: where a step is looked at closely
    _chkStepRaw(s) { return s.op === 'mqtt' && this._mqttPress(s.topic, s.payload) ? ` <span class="muted">${T('chk_s_mqtt', { topic: esc(s.topic), payload: esc(shorten(s.payload, 200)) })}</span>` : ''; },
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
      const press = s.op === 'mqtt' ? this._mqttPress(s.topic, s.payload) : null;
      if (press) return `<span title="${T('chk_s_mqtt', { topic: esc(s.topic), payload: esc(shorten(s.payload, 200)) })}">${esc(press)}</span>`;
      if (s.op === 'mqtt') return T('chk_s_mqtt', { topic: esc(s.topic), payload: esc(shorten(s.payload, 40)) });
      if (s.op === 'run') return T('chk_s_run', { name: nm(s.id) });
      // (a part of a second is said as it is: as a clock time, half a second read "+0:01")
      if (s.op === 'advance') return T('chk_s_advance', { dur: esc(s.ms % 1000 ? `${s.ms / 1000} ${T('chk_e_s')}` : fmtDurLong(s.ms)) });
      return T('chk_s_next');
    },
    // what the run in the sandbox suggests checking: states that changed, and how each automation and script ended
    _checkSuggest() {
      const g = this._sbx, eng = g.eng, out = [];
      // what the function changed (whatever you set yourself is a step, not an outcome), as it ended: its state where that
      // changed, and each value it set (outcome.js): "the lamp ends on" passes however bright the automation makes it
      const evidence = runEvidence(eng);
      const left = leftBy(eng.log.filter((e) => e.kind === 'state' && e.by !== 'you'), (k) => eng.shown(k))
        .map((x) => ({ id: x.id, state: eng.isVague(x.id, '') ? null : x.state, attrs: Object.fromEntries(Object.entries(x.attrs).filter(([k]) => !eng.isVague(x.id, k))) }));
      const runs = new Set(eng.log.filter((e) => e.kind === 'run').map((e) => e.key));
      outcomeExpect({ evidence, states: left.filter((x) => x.state != null), attrs: left, ends: [...runs].map((k) => endOf(k, eng.log, sbxGoing(eng))).filter(Boolean) }).forEach((x) => out.push({ x, on: true }));
      // (0.39.0b4) one whose run isn't over has nothing to expect of it yet: not that it ran to the end, and not that it doesn't run
      const going = new Set(sbxGoing(eng).map((x) => x.key));
      [...this._model.nodes.values()].filter((n) => n.kind === 'member' && /^(automation|script)$/.test(n.domain) && !runs.has(n.key) && !going.has(n.key)).forEach((n) => out.push({ x: { k: 'notran', id: n.key }, on: false }));
      // (0.39.0) the function's rules, to be held to here too: one this run breaks, ticked (it is why it is worth keeping)
      const fnHas = new Set(this._fnRules(g.label).map((x) => canon(x)));
      this._checkRules(g.label).filter((x) => !fnHas.has(canon(x))).forEach((x) => { out.push({ x, on: hearRule(eng, x, { evidence, at: g.rec.at }).says === 'broken' }); });
      return out;
    },
    _renderChecks(soft) {
      // (0.37.0) the function's Checks tab lists them too
      this._checksDraw();
      // (0.37.0) in the sandbox they are a tab of their own, beside the timeline, with their number on it (Save as a
      // check is also beside Undo, under what was just done)
      const d = this._$.drawer, box = d.querySelector('.sbchk'), g = this._sbx;
      if (!box || !g) return;
      const label = g.label, list = this._ver ? [] : this._checksOf(label), res = this._checkResOf(label);
      const can = !this._ver && !g.busy && !!g.rec && g.rec.steps.length > 0, sig = [list.map((c) => c.id + c.name + (res.has(c.id) ? res.get(c.id).at : '')).join(), can].join('|');
      const tab = d.querySelector('.sbtabs [data-tab="chk"]');
      if (tab) { tab.hidden = !!this._ver; const n = tab.querySelector('.fbn'); if (n) { n.textContent = list.length || ''; n.hidden = !list.length; } }
      if (soft && box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      this._put(box, this._ver ? '' : this._checksHtml(label, { sandbox: true, can }));
    },
    // of: what this run is a new recording of: { label, id, on: the mark it had as the recording began, c: the check } (it is saved
    // over, while it is still that)
    _checkSaveDlg(of) {
      const g = this._sbx;
      // (0.39.0b16, found by answers that come late: while something is played there, what there is of it is no scenario yet)
      if (!g || g.busy || !g.rec || !g.rec.steps.length || this._ver) return;
      const c = of && of.c, had = c ? c.expect.map((x) => canon(x)) : [];
      const sug = (c ? c.expect.map((x) => ({ x, on: true })) : []).concat(this._checkSuggest().filter((s) => !had.includes(canon(s.x))).map((s) => (c ? { x: s.x, on: false } : s)));
      // (the rules this very run breaks: one it is kept for is broken again as the check is heard, and that is no news)
      const broke = new Set(sug.filter((s) => isRule(s.x) && hearRule(g.eng, s.x, { at: g.rec.at }).says === 'broken').map((s) => canon(s.x)));
      this._chkDraft = { label: g.label, nid: uid(), sug, broke, of: of || null, newer: '', name: c ? c.name : unhtml(this._chkStepText(g.rec.steps[0])), rec: g.rec, real: g.eng.real, reads: g.eng.hangsOn, going: [...new Set(sbxGoing(g.eng).map((x) => x.key))] };
      this._checkSaveDraw();
      const n = this._$.modal.querySelector('input[name="ckname"]'); if (n) { n.focus(); n.select(); }
    },
    _checkSaveDraw() {
      const d = this._chkDraft, m = this._$.modal, again = !!d.of;
      // (0.39.0b9) the check was changed or deleted while this was recorded: said, with what can be done; the recording is kept
      const newer = !d.newer ? '' : `<div class="cknewer" role="alert"><ha-icon icon="mdi:account-alert-outline" aria-hidden="true"></ha-icon><div><p>${d.newer === 'gone' ? T('chk_newer_gone') : T('chk_again_newer')}</p><div class="cknewb">`
        + `${d.newer === 'gone' ? '' : btn({ act: 'chk-save-over', icon: 'mdi:content-save-alert-outline', text: T('chk_newer_mine') })}${btn({ kind: d.newer === 'gone' ? 'secondary' : 'text', act: 'chk-save-new', icon: 'mdi:clipboard-plus-outline', text: T('chk_newer_new') })}</div></div></div>`;
      const cap = this._checkCapture(d.label, { states: d.real, at: d.rec.at, had: d.of ? d.of.c.start : {}, reads: d.reads, items: d.rec.items, expect: d.sug.filter((s) => s.on).map((s) => s.x) }), unknown = cap.unknown;
      // (0.39.0b11) recorded again: what it starts from stays as it was first recorded, and what it needs besides is as the home is now.
      // Both are said: a check of a day with Away on isn't quietly one of an ordinary day
      const had = again ? d.of.c.start : {}, set = new Set(d.rec.steps.filter((s) => s.op === 'set').map((s) => s.id)), need = new Set(d.reads.concat(d.sug.flatMap((s) => expEnts(s.x)), this._fnRules(d.label).flatMap(expEnts)));
      const kept = Object.keys(cap.start).filter((k) => had[k]).length, fresh = again ? Object.keys(cap.start).filter((k) => !had[k] && need.has(k) && !set.has(k)) : [];
      const since = ((d.of || {}).filled || []).filter((k) => cap.start[k] && need.has(k) && !set.has(k));
      const starts = !again ? '' : section({ title: T('chk_again_from_h'), body: `<p class="muted">${esc(P('chk_again_kept', kept))}${fresh.length ? ' ' + esc(T('chk_again_fresh', { what: fresh.map((k) => this._checkStSays(k, cap.start[k].state)).join(' \u00b7 ') })) : ''}${since.length ? ' ' + esc(P('chk_again_since', since.length, { what: since.map((k) => this._checkName(k)).join(', ') })) : ''}</p>`, key: 'ckfrom' });
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#saved-checks',
        cls: 'ckdlg', icon: 'mdi:clipboard-check-outline', title: again ? T('chk_again_h') : T('chk_save_h'), lead: again ? T('chk_again_lead') : T('chk_save_lead'),
        body: ''
          + field({ label: T('chk_name'), control: `<input name="ckname" maxlength="160" value="${esc(d.name)}">` })
          + starts
          + section({ title: T('chk_steps_h'), body: `<ol class="cksteps">${d.rec.steps.map((x) => `<li>${this._chkStepText(x)}${this._chkStepRaw(x)}</li>`).join('')}</ol>` })
          + section({ title: T('chk_expect_h'), body: d.sug.length ? d.sug.map((s, i) => `<label class="chk"><input type="checkbox" name="ckx" value="${i}"${s.on ? ' checked' : ''}><span>${this._expText(s.x)}</span></label>`).join('') : `<p class="muted">${T('chk_expect_none')}</p>` })
          + (d.going.length ? `<p class="muted ckgoing">${esc(T('chk_save_going', { what: d.going.map((k) => this._checkName(k)).join(', ') }))}</p>` : '')
          // (0.39.0b9) what it needs and nothing here knows: said before it is saved, not at its first run
          + (unknown.length ? `<p class="muted ckunknown">${esc(T('chk_save_unknown', { what: unknown.map((k) => this._checkName(k)).join(', ') }))}</p>` : '')
          + newer + '<div class="dval" role="status"></div>',
        foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-save-go', text: again ? T('chk_again_b') : T('chk_save_b') } }),
      });
    },
    // how: 'over' what is there now, though it was changed while this was recorded; 'new': as a check of its own
    async _checkSaveGo(how) {
      const m = this._$.modal, d = this._chkDraft, say = (x) => { m.querySelector('.dval').textContent = x; };
      if (!d) return;
      d.name = m.querySelector('input[name="ckname"]').value.trim();
      const on = [...m.querySelectorAll('input[name="ckx"]:checked')].map((x) => +x.value);
      d.sug.forEach((s, i) => { s.on = on.includes(i); });
      const expect = d.sug.filter((s) => s.on).map((s) => s.x);
      if (!expect.length) { say(T('chk_pick_one')); return; }
      const of = how === 'new' ? null : d.of;
      const c = this._checkMade({ id: of ? of.id : d.nid, name: d.name || T('chk_default'), at: d.rec.at, start: this._checkCapture(d.label, { states: d.real, at: d.rec.at, had: d.of ? d.of.c.start : {}, reads: d.reads, items: d.rec.items, expect }).start, items: d.rec.items, steps: d.rec.steps, answers: d.rec.answers, expect }, say);
      if (!c) return;
      // (0.39.0b16) heard first as it will be, from what is kept of it (lib/sandbox/judge.js asKept). Where that isn't what came of the run, it is said,
      // and kept only when asked again: the person knows what it is for
      const mark = canon([c.start, c.steps, c.expect]);
      if (d.told !== mark) {
        const heard = await this._dlgSaves(async () => { const h = await this._checkHeard(d.label, c, d.broke); return { ok: !h.cant && !h.other, said: h.cant ? T('chk_save_cant', { why: h.cant }) : T('chk_save_other', { what: h.other }) }; });
        if (this._chkDraft !== d) return;
        if (!heard.ok) { d.told = mark; return; }
      }
      const r = await this._dlgSaves(() => this._boardChange([{ op: 'check', label: d.label, id: c.id, on: !of ? null : how === 'over' ? this._checkMark(d.label, of.id) : of.on, to: c }], { label: d.label, text: T('chk_u_save', { name: c.name }) }));
      if (this._chkDraft !== d) return;
      if (r.why === 'changed' && of) { d.newer = r.res.changed[0].now ? 'changed' : 'gone'; this._checkSaveDraw(); const b = m.querySelector('.cknewb button'); if (b) { b.focus(); b.scrollIntoView({ block: 'nearest' }); } return; }
      if (!r.ok) return;
      this._chkDraft = null;
      this._closeModal();
      this._toast(T('chk_saved', { name: c.name }), [{ text: T('undo'), fn: this._undoLast() }]);
    },
    // a run that is to be kept as a check, played as it would be kept: whoever keeps one asks this first (here, Try variations, a conflict; Explore for
    // several at once) → { cant: why it can't be told, in words ('': it can), other: what of its own comes out otherwise than in the run it is made of,
    // in words ('': nothing) }. broke: the rules that very run broke
    async _checkHeard(label, c, broke) {
      let r;
      try { r = asKept(await (await this._judge.open(label, [c])).hear(0)); } catch (e) { return { cant: errText(e), other: '' }; }
      return { cant: r.cant == null ? '' : r.cant || T('cmp_o_cant'), other: r.cant != null ? '' : r.own.filter((q) => !(broke && broke.has(canon(q.x)))).map((q) => unhtml(this._expText(q.x, q.got, q))).join('; ') };
    },
    // a check as it can be kept, from what was put together for one; else null, and say(why): more than one may hold, in numbers; a
    // value too long; nothing a check can be made of. (0.36.4, D23: never kept cut short)
    _checkMade(raw, say) {
      const over = checkOver(raw), c = cleanCheck(raw);
      if (over.length) say(T('bd_over', { what: overSaid(over) }));
      else if (!c) say(T('chk_cant'));
      else if (c.cut) say(T('chk_too_long'));
      return over.length || !c || c.cut ? null : c;
    },
    async _checkDel(id) {
      const label = this._data.ui.current, c = this._checksOf(label).find((x) => x.id === id);
      if (!c) return;
      const r = await this._boardChange([{ op: 'check', label, id, to: null }], { label, text: T('chk_u_del', { name: c.name }) });
      this._toast(r.ok ? T('chk_deleted', { name: c.name }) : r.said, r.ok ? [{ text: T('undo'), fn: this._undoLast() }] : []);
    },
    _checksSoon(label) { this._clock.after('checks', 400, () => this._runChecks(label)); },
    // what a function's saved checks are run with: its rules, the automations and scripts in it, and the configs (0.39.0b9). What came
    // of a run is of the checks and this, wherever it is kept (here, in Compare, a version's dialog, Try variations, Explore):
    // with any of it another now it is no answer
    _checkWith(label) { return canon([this._fnRules(label), this._fnRulesCut(label), this._ents.filter((e) => (e.labels || []).includes(label) && /^(automation|script)\./.test(e.entity_id)).map((e) => e.entity_id).sort(), this._cfgGen || 0, this._checkOff(label), this._hass.config && this._hass.config.time_zone]); },
    // (0.39.0b12) which of the automations its checks run are off: they start nothing, unless the check says that they were on
    _checkOff(label) {
      const ids = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(this._checksOf(label).flatMap((c) => c.items || []));
      return [...new Set(ids)].filter((id) => String(id).startsWith('automation.') && (this._hass.states[id] || {}).state === 'off').sort();
    },
    _checksMark(label) { return canon(this._checksOf(label)) + this._checkWith(label); },
    // how each of a function's checks stands (check id → result), those that have an answer for how things are now: what came of it
    // here; else what another board (or this one, before) found on just that, as the integration keeps it (kept: how it came out
    // and when, not each expectation)
    _checkResOf(label) {
      const list = this._checksOf(label), out = new Map();
      if (!list.length) return out;
      const conf = this._chkConf(label), on = this._checkWith(label);
      list.forEach((c) => {
        // (0.39.0b16, an outside audit, A: one decision, in lib/confirm.js, on what came of it here and what the integration keeps)
        const r = conf.stands(c.id, this._ckText(c), on, this._sync.keptOf(label, c.id)), k = r ? null : this._sync.resultOf(label, c.id);
        if (r) out.set(c.id, Object.assign(r.x, { of: c }));
        else if (k) out.set(c.id, { kept: true, says: saysOfKept(k.how), ok: k.how === 'ok', unsure: k.how === 'unsure' ? k.why || T('chk_unsure_w') : null, why: k.why || '', res: [], at: k.at, ha: k.ha });
      });
      return out;
    },
    // what came of a function's checks here, and which of it stands (lib confirm.js decides; here it is asked, told and drawn)
    _chkConf(label) { if (!this._chkConfs.has(label)) this._chkConfs.set(label, new Confirms(LEFT_MAX)); return this._chkConfs.get(label); },
    // a check as written, as text: once for each as it is held (a change to one makes another)
    _ckText(c) { const m = this._ckTexts || (this._ckTexts = new WeakMap()); if (!m.has(c)) m.set(c, canon(c)); return m.get(c); },
    // (0.39.0b12) one Home Assistant said is of something that is another now, with nothing else that stands for it: 'again' while it is run
    // again by itself and until that is confirmed; 'left' once that was tried as often as it is (then it is for the person to try); null: not that
    _checkNo(label, c) { return this._sync.resultOf(label, c.id) ? null : this._chkConf(label).waiting(c.id, this._ckText(c), this._checkWith(label)); },
    _checkNoWas(label, c, words) { const { x } = this._chkConf(label).last(c.id); return words[howStands(x)]; },
    // ... counted: { n, ok, failed, unsure, old: those with no answer for how things are now, again, left: how many of these are being run
    // again, and how many couldn't be confirmed (_checkNo), at: when the oldest answer was given }
    _checkStand(label) {
      const n = this._checksOf(label).length, xs = n ? [...this._checkResOf(label).values()] : [], many = (how) => xs.filter((x) => howStands(x) === how).length, no = n > xs.length ? this._checksOf(label).map((c) => this._checkNo(label, c)) : [];
      return { again: no.filter((x) => x === 'again').length, left: no.filter((x) => x === 'left').length, n, ok: many('ok'), failed: many('failed'), unsure: many('unsure'), old: n - xs.length, at: xs.length ? Math.min(...xs.map((x) => x.at)) : null };
    },
    // the first of its checks, in their order, that failed; else that can't tell: the one meant where a function is said to have one
    _checkFirstBad(label) {
      const res = this._checkResOf(label), of = (how) => this._checksOf(label).find((c) => { const x = res.get(c.id); return x && howStands(x) === how; }), c = of('failed') || of('unsure');
      return c ? c.id : null;
    },
    _checkCovered(label, k) {
      if (!k.startsWith('c_')) return true;
      const ci = k.indexOf('|check:'), cid = ci > 0 ? k.slice(ci + 7) : '';
      if (!cid || !this._checksOf(label).some((c) => c.id === cid)) return true;
      return this._checkResOf(label).has(cid);
    },
    // ---- editing a saved check (0.11.2): its name, its steps (order, values, taking one out) and what it expects
    // (each one's state, taking one out, adding one); saved through cleanCheck as a new one is
    // rule: opened to add one
    // _chkEdit: { label, id, fn (the function's rules), on: the mark what it opened on had, c: the draft, newer: '' | 'changed' |
    //   'gone' (it was, somewhere else, meanwhile), nid: its id if it is saved as a new one, bad: what is typed wrong }
    _checkEditDlg(id, rule) {
      const label = this._data.ui.current, c = this._checksOf(label).find((x) => x.id === id);
      if (!c || this._ver) return;
      this._chkEdit = this._checkEditOn({ label, id }, c);
      if (rule) { this._checkRuleAdd(); return; }
      this._checkEditDraw();
      const n = this._$.modal.querySelector('input[name="ckname"]'); if (n) n.focus();
    },
    // (0.39.0) the function's own rules, in the same dialog: only its Rules. add: opened to add one. x: with this one added
    _rulesDlg(add, x) {
      const label = this._data.ui.current;
      if (!label || this._ver) return;
      this._chkEdit = this._checkEditOn({ label, id: FN_RULES_ID, fn: true }, this._fnRulesDraft(label));
      if (x && cleanRule(x)) {
        this._chkEdit.c.expect.push(cleanRule(x)); this._checkEditDraw();
        // (it is the last one: brought into view, with the focus on its first control)
        const f = [...this._$.modal.querySelectorAll('select[data-ckr][data-f="k"]')].pop(); if (f) { f.focus(); f.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      if (add || !this._chkEdit.c.expect.length) { this._checkRuleAdd(); return; }
      this._checkEditDraw();
    },
    // ---- (0.39.0b3) a dialog that edits a kept record saves over what it opened on, never over what someone saved since:
    // (0.39.0b9) what it opened on is the mark it had, and the integration says when that isn't what is there any more
    _checkEditOn(d, c) { return Object.assign(d, { on: this._checkMark(d.label, d.id), c: JSON.parse(JSON.stringify(c)), newer: '', nid: uid(), bad: new Map() }); },
    // mine: saved over what is there now (a check deleted meanwhile: as a new one). Asked for by name, once
    _checkEditMine() {
      const d = this._chkEdit;
      if (!d) return undefined;
      if (d.newer === 'gone' && !d.fn) { d.id = d.nid; d.on = null; } else d.on = this._checkMark(d.label, d.id);
      d.newer = '';
      return this._checkEditGo();
    },
    // theirs: the dialog shows what is kept now, and what was written here is let go (deleted meanwhile: there is nothing to show)
    _checkEditTheirs() {
      const d = this._chkEdit, now = d && (d.fn ? this._fnRulesDraft(d.label) : this._checksOf(d.label).find((x) => x.id === d.id));
      if (!d) return;
      if (!now) { this._chkEdit = null; this._closeModal(); return; }
      this._checkEditOn(d, now);
      this._checkEditDraw();
    },
    // (0.39.0b8) the one way a function's rules change, wherever they are changed (the dialog, a guess of Explore's). on: the mark
    // of the rules they were made from, when that isn't what is here now. What shows the rules, or was held to them, follows by
    // itself (_boardMoved)
    _rulesSave(label, rules, on) {
      const seen = new Set(), list = rules.filter((x) => { const k = canon(x); if (seen.has(k)) return false; seen.add(k); return true; });
      return this._boardChange([Object.assign({ op: 'check', label, id: FN_RULES_ID, to: list.length ? fnRulesRecord(list, Date.now()) : null }, on !== undefined ? { on } : {})], { label, text: T('rules_u_save', { fnName: this._fnName(label) }) });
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
        const i = +li.dataset.rule, b = d.bad.get(d.c.expect[i]), say = li.querySelector('.ckbad'), text = this._ruleBadText(b), edge = li.querySelector('.ckedge');
        if (edge) edge.textContent = b ? '' : this._ruleEdge(d.c.expect[i]);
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
    _checkEdge(t) {
      const d = this._chkEdit, li = t.closest('li'), x = d && li && d.c.expect[+t.dataset.ckr], el = li && li.querySelector('.ckedge'), u = li && li.querySelector('select[data-f="unit"]');
      if (!x || !el) return;
      const r = typedNumber(t.value, { unit: +(u && u.value) || 1 });
      el.textContent = r.bad ? '' : this._ruleEdge(Object.assign({}, x, { secs: r.v }));
    },
    _checkEditDraw() { const m = this._$.modal; m.hidden = false; m.innerHTML = this._checkEditHtml(); },
    // (0.39.0b10) the function was read again while the editor is open (a piece added to it, a config that came in late): what a rule or an
    // expectation can be about takes that in, and what is picked, typed and in hand stays. It was the list as it opened
    _checkEditLists() {
      const LISTS = 'select[data-f="id"],select[data-f="other"],select[name="ckxid"]', m = this._$.modal, was = this._chkEdit && !m.hidden && m.querySelector('.ckdlg') ? [...m.querySelectorAll(LISTS)] : [];
      if (!was.length) return;
      const t = document.createElement('template');
      t.innerHTML = this._checkEditHtml();
      const now = [...t.content.querySelectorAll(LISTS)];
      if (now.length === was.length) was.forEach((s, i) => { const v = s.value; if (s.innerHTML !== now[i].innerHTML) { s.innerHTML = now[i].innerHTML; s.value = v; } });
    },
    _checkEditHtml() {
      const d = this._chkEdit, c = d.c, unsaid = c.expect.some((x) => this._ruleUnsaid(x));
      // (0.39.0b3) it was saved elsewhere since this was opened (another tab, another person): said, with what can be done.
      // What is written here stays as it is until one of the two is picked
      const newer = !d.newer ? '' : `<div class="cknewer" role="alert"><ha-icon icon="mdi:account-alert-outline" aria-hidden="true"></ha-icon><div><p>${d.newer === 'gone' ? T('chk_newer_gone') : d.fn ? T('chk_newer_rules') : T('chk_newer')}</p><div class="cknewb">`
        + `${btn({ act: 'chk-edit-mine', icon: 'mdi:content-save-alert-outline', text: d.newer === 'gone' ? T('chk_newer_new') : T('chk_newer_mine') })}${btn({ kind: 'text', act: 'chk-edit-theirs', icon: 'mdi:reload', text: d.newer === 'gone' ? T('chk_newer_drop') : T('chk_newer_theirs') })}</div></div></div>`;
      const stepField = (i, s) => (s.op === 'set' && !(s.attrs && s.state == null) ? `<input data-ckst="${i}" aria-label="${esc(T('chk_e_value', { name: this._checkName(s.id) }))}" value="${esc(s.state == null ? '' : s.state)}">`
        : s.op === 'advance' ? `<input data-ckst="${i}" type="number" min="0" step="any" inputmode="decimal" aria-label="${esc(T('chk_e_seconds'))}" value="${esc(d.bad.has(s) ? d.bad.get(s).ms.raw : (s.ms || 0) / 1000)}"${d.bad.has(s) ? ' aria-invalid="true"' : ''}><span class="muted">${T('chk_e_s')}</span><span class="ckbad" role="alert">${d.bad.has(s) ? esc(this._numBadText(d.bad.get(s).ms.why, 'wait')) : ''}</span>`
          : s.op === 'event' ? `<input data-ckst="${i}" aria-label="${esc(T('sbx_event_type'))}" value="${esc(s.type || '')}">` : '');
      const off = (x) => (x ? ' disabled' : '');
      const steps = c.steps.map((s, i) => `<li class="ckeo${d.bad.has(s) ? ' ckwrong' : ''}" data-key="st${i}"><span class="cket">${this._chkStepText(s)}${this._chkStepRaw(s)}</span>${stepField(i, s)}`
        + `<button class="ib" data-act="chk-st-up" data-i="${i}" title="${esc(T('chk_e_up'))}"${off(i === 0)}><ha-icon icon="mdi:arrow-up"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-down" data-i="${i}" title="${esc(T('chk_e_down'))}"${off(i === c.steps.length - 1)}><ha-icon icon="mdi:arrow-down"></ha-icon></button>`
        + `<button class="ib" data-act="chk-st-del" data-i="${i}" title="${esc(T('chk_e_drop_step'))}"${off(c.steps.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`).join('');
      const rules = c.expect.map((x, i) => (isRule(x) ? this._ruleHtml(c, x, i, !d.fn && c.expect.length < 2, d.fn, d.bad.get(x)) : '')).join(''), later = this._sync.later(d.label, d.id);
      if (d.fn) {
        const held = this._checkRules(d.label).filter((x) => x.k !== 'times').length;
        return dialog({ help: 'testing#rules',
          cls: 'ckdlg ckfn', icon: 'mdi:ruler', title: T('rules_h', { fnName: esc(this._fnName(d.label)) }), lead: T('rules_lead'), wide: true,
          body: `${rules ? `<ul class="cksteps cked">${rules}</ul>` : `<p class="muted">${T('rules_none')}</p>`}${btn({ kind: 'text', act: 'chk-r-add', icon: 'mdi:plus', text: T('chk_rule_add') })}${held ? `<p class="muted">${P('rules_in_checks', held)}</p>` : ''}${newer}<div class="dval" role="status"></div>`,
          foot: dialogFoot({ cancel: 'cancel', primary: { act: 'chk-edit-go', cls: 'named', text: T('rules_save', { fnName: this._fnName(d.label) }), title: T('rules_save', { fnName: this._fnName(d.label) }), disabled: unsaid }, reason: unsaid ? T('chk_rule_unsaid') : '' }),
        });
      }
      const exps = c.expect.map((x, i) => (isRule(x) ? '' : `<li class="ckeo" data-key="x${i}"><span class="cket">${x.k === 'state' ? T('chk_x_state', { name: esc(this._checkName(x.id)), state: '' }) : x.k === 'attr' ? T('chk_x_state', { name: esc(this._subjName(x.id, x.attr)), state: '' }) : this._expText(x)}</span>${x.k === 'state' || x.k === 'attr' ? `<input data-ckx="${i}" aria-label="${esc(T('chk_e_state'))}" value="${esc(x.state)}">` : ''}`
        + `<button class="ib" data-act="chk-x-del" data-i="${i}" title="${esc(T('chk_e_drop_x'))}"${off(c.expect.length < 2)}><ha-icon icon="mdi:close"></ha-icon></button></li>`)).join('');
      // what an expectation can be about: what it starts from, what took part, and what's on the board
      const ids = [...new Set(Object.keys(c.start).concat(c.items, this._model ? [...this._model.nodes.keys()].filter((k) => !k.includes(':')) : []))].sort((a, b) => this._checkName(a).localeCompare(this._checkName(b)));
      const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
      return dialog({ help: 'testing#saved-checks',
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
    async _checkEditGo() {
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
      const say = (x) => { m.querySelector('.dval').textContent = x; };
      let r, c = null;
      if (d.fn) r = await this._dlgSaves(() => this._rulesSave(d.label, d.c.expect.map(cleanRule).filter(Boolean), d.on));
      else {
        const raw = Object.assign({}, d.c, { id: d.id, name: (d.c.name || '').trim() || T('chk_default') }), kept = this._sync.later(d.label, d.id);
        // (what a newer board expects of it isn't cut: it goes back as it is with the check. It couldn't be saved at all)
        c = kept && cleanCheck(raw) && (cleanCheck(raw).cut || []).join() === 'unknown' ? cleanCheck(raw) : this._checkMade(raw, say);
        if (!c) return;
        r = await this._dlgSaves(() => this._boardChange([{ op: 'check', label: d.label, id: d.id, on: d.on, to: c }], { label: d.label, text: T('chk_u_save', { name: c.name }) }));
      }
      if (this._chkEdit !== d) return;
      // (0.39.0b3) saved elsewhere since it was opened: not saved over, and what is written here is kept
      if (r.why === 'changed') { d.newer = !d.fn && !r.res.changed[0].now ? 'gone' : 'changed'; this._checkEditDraw(); const b = m.querySelector('[data-act="chk-edit-theirs"]'), n = m.querySelector('.cknewer'); if (b) b.focus(); if (n) n.scrollIntoView({ block: 'nearest' }); return; }
      if (!r.ok) return;
      this._chkEdit = null;
      this._closeModal();
      const undo = [{ text: T('undo'), fn: this._undoLast() }];
      // (0.39.0b10) from a comparison: said on it, with what wasn't saved by this (the change being tried)
      if (d.fn && this._cmpRulesSaved(undo[0].fn)) return;
      this._toast(d.fn ? P('rules_saved', this._fnRules(d.label).length) : T('chk_edited', { name: c.name }), undo);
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
      this._chkImport = null;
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
    async _checkImportGo() {
      const m = this._$.modal, t = m.querySelector('textarea.ckjson'), say = (x) => { m.querySelector('.dval').textContent = x; };
      if (!t) return;
      let o;
      try { o = JSON.parse(t.value); } catch (e) { say(T('chk_import_bad')); return; }
      if (!o || typeof o !== 'object' || o.functions_board_check !== 1) { say(T('chk_import_bad')); return; }
      // (held to what this board knows: a part of it from a newer board is said, not dropped)
      const label = this._data.ui.current, over = checkOver(o), c = cleanCheck(Object.assign({}, o, { id: (this._chkImport = this._chkImport || uid()) }), { stored: true });
      if (over.length) { say(T('bd_over', { what: overSaid(over) })); return; }
      if (!c) { say(T('chk_cant')); return; }
      if (c.cut) { say(c.cut.includes('unknown') ? T('chk_import_newer') : T('chk_too_long')); return; }
      const r = await this._dlgSaves(() => this._boardChange([{ op: 'check', label, id: c.id, on: null, to: c }], { label, text: T('chk_u_save', { name: c.name }) }));
      if (!r.ok) return;
      this._chkImport = null;
      this._closeModal();
      this._toast(T('chk_imported', { name: c.name }), [{ text: T('undo'), fn: this._undoLast() }]);
    },
    // a function's checks replayed on its configs as they are; without force, only those with no answer yet for how things are
    // now. given: the configs the scan already read (another function's)
    async _runChecks(label, ids, force, given) {
      // (0.36.4, D28) → { n, done, failed, unsure }: how many it was asked to replay and how many have an answer that is of how
      // things are now (a caller counting a whole run needs to know what didn't run)
      const list = this._checksOf(label).filter((c) => !ids || ids.includes(c.id));
      const sum = () => { const res = this._checkResOf(label), xs = list.map((c) => res.get(c.id)).filter(Boolean); return { n: list.length, done: xs.length, failed: xs.filter((x) => howStands(x) === 'failed').length, unsure: xs.filter((x) => howStands(x) === 'unsure').length }; };
      if (!list.length || this._ver) return { n: list.length, done: 0, failed: 0, unsure: 0 };
      // (0.39.0b12) one that couldn't be confirmed is tried again when it is asked for, or something it is of moved; one that waits to be
      // tried again has its moment (_checksTold)
      const have = this._checkResOf(label), conf = this._chkConf(label), old = force ? list.filter((c) => this._checkNo(label, c) === 'left') : [];
      if (old.length) { this._heldOld(); old.forEach((c) => conf.afresh(c.id)); }
      // (0.39.0b16, an outside audit, A) what came of one here was put aside by a run the integration keeps: this page may hold something old (it
      // can miss a change), so all of it is read anew before that one is run again, once
      const kept = (c) => conf.aside(c.id, this._ckText(c), this._sync.keptOf(label, c.id));
      if (!force && list.some((c) => kept(c) === 'first')) this._heldOld();
      const todo = force ? list : list.filter((c) => (!have.has(c.id) || have.get(c.id).kept) && kept(c) !== 'same' && !conf.rests(c.id, this._ckText(c), this._checkWith(label)));
      if (!todo.length) { this._checksTell(label); return sum(); }
      const on = this._checkWith(label), run = await this._judge.open(label, todo, { given }), mine = new Set();
      for (let idx = 0; idx < todo.length; idx++) {
        const c = todo[idx];
        let x;
        try {
          const r = await run.hear(idx);
          x = { says: r.says, ok: r.ok, unsure: r.unsure, res: r.res, exp: run.held[idx].expect, given: r.given, from: this._checkFrom(c, r), ran: [...new Set((r.log || []).filter((e) => e.kind === 'run' && e.outcome === 'finished').map((e) => e.key))], uncap: (r.gaps || []).some((y) => y.why === 'uncaptured' || y.why === 'unsaid'), going: [...new Set((r.going || []).map((y) => y.key))] };
        } catch (e) { x = { says: 'cant', ok: false, unsure: errText(e), res: [] }; }
        const of = this._ckText(c);
        conf.ran(c.id, { of, on, key: x.given ? canon([of, x.given]) : null, x: Object.assign(x, { of: c, at: Date.now() }) }); mine.add(c.id);
      }
      this._checksTell(label, mine, force);
      this._checkViewsChanged(label);
      return sum();
    },
    _checkViewsChanged(label) {
      this._applyCheckProblems(label);
      if (this._data.ui.current === label || (this._sbx && this._sbx.label === label)) this._renderChecks();
    },
    // (0.39.0b9) how a function's checks came out here, told to the integration, which keeps it for every board and for the function's
    // history: what is of how things are now. ran (check ids): those just run, unless it has the same already from a moment
    // ago (force: all the same). (0.39.0b11) Without it: those it has no answer for. Its own look at a change comes a moment after this page
    // has run the checks again, and until then what it had seemed to count still; or it was starting. What it doesn't take was run on
    // something that is another now, which this page hasn't heard of yet (what an area holds, say): that is no answer here either, and it
    // is run again a little later, a few times at most
    _checksTell(label, ran, force) {
      const on = this._checkWith(label), conf = this._chkConf(label), no = (c) => conf.refused(c.id, this._ckText(c));
      const own = (c) => { const r = conf.last(c.id); return r && r.of === this._ckText(c) && r.on === on && r.key != null ? r.x : null; };
      // (0.39.0b16, an outside audit, A) each run is told, also one that came out as the integration has it already: only its answer says which of
      // the kept runs this one is, and what came of it here stands by that (lib/confirm.js). Not one that the integration's own put aside and
      // that was run again on just the same (unless it is the person who asks): two boards would take turns
      const aside = (c) => !force && conf.aside(c.id, this._ckText(c), this._sync.keptOf(label, c.id)) === 'same';
      const list = this._checksOf(label).filter((c) => own(c) && !aside(c) && (ran ? ran.has(c.id) : !no(c) && !this._sync.resultOf(label, c.id)));
      const told = list.map((c) => { const x = own(c); return { id: c.id, how: howStands(x), why: this._checkWhy(c, x), given: x.given }; });
      if (!told.length) return;
      this._ha.quiet(this._checksTold(label, list, told), 'the answer shows here all the same', null);
    },
    async _checksTold(label, list, told) {
      // (drawn again whenever how one stands is another: with its answer, the integration's own list says already how it does)
      const conf = this._chkConf(label), t = conf.told(list.map((c) => c.id)), r = await this._sync.checksRan(label, told);
      // (0.39.0b12) said to be of something else: no answer from this moment on, on any count (it stood as "Passes, on what is saved" for
      // as long as the page was open)
      conf.heard(t, (id) => (!r ? null : r.took.includes(id) ? 'took' : r.other.includes(id) ? 'other' : r.known ? 'not' : null), (id) => (r && r.runs ? r.runs[id] : null));
      // checksRan applies the whole label's snapshot, even for an older ticket. Its current
      // answers can change independently of the waiting flags on the submitted checks.
      this._checkViewsChanged(label);
      this._pageRefresh();
      // (something it was given is another in Home Assistant, and this board hadn't heard: all of it is read anew. (0.39.0) Not where it was the
      // check that another board changed meanwhile: that began every other answer again, a comparison on the page among them)
      const tries = conf.tries();
      if (tries) this._clock.after('chkleft:' + label, LEFT_MS * 3 ** (tries - 1), () => { if (this._checksOf(label).some((c) => conf.unheard(c.id, this._ckText(c), this._checkWith(label)))) this._heldOld(); conf.due(); return this._runChecks(label); });
    },
    // why a check didn't pass, in plain words ('' when it did)
    _checkWhy(c, x) {
      const how = howStands(x);
      if (how !== 'failed') return how === 'ok' ? '' : String(x.unsure || '');
      const i = firstBad(x.res);
      return i < 0 ? x.why || '' : unhtml(this._expText((x.exp || c.expect)[i], x.res[i].got, x.res[i]));
    },
    // what a function's checks run with (runCheck's o), read once for all of them: { items: each check's automations and
    // scripts [{ id, cfg }], of(items) → o for those }. (Apart since the comparison of an edit runs them too, on two versions)
    // also: configs that run besides ([{ id, cfg }]: an edit's), and (0.39.2) what a helper goes by with settings that aren't saved ([{ id, reads }])
    // (0.39.0b16) What each run rests on is told by the process that played it (bench/given.py), from what it was given and what of the home
    // it reached for; the integration holds that against what Home Assistant has now (reader.given_now, checks.py).
    // of(items, { ids: all it was to be handed, also one that couldn't be read })
    async _checksWith(label, list, given, also = []) {
      const members = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).filter((e) => /^(automation|script)\./.test(e));
      const cfgOf = new Map((given || []).map((x) => [x.id, x.cfg]));
      const ids1 = list.map((c) => [...new Set(members.concat(c.items || []))]);
      const itemsFor = async (ids) => {
        const cfgs = await Promise.all(ids.map((e) => (cfgOf.has(e) ? cfgOf.get(e) : this._fetchConfig(e))));
        return ids.map((e, i) => ({ id: e, cfg: cfgs[i] })).filter((x) => x.cfg);
      };
      const itemsList = await Promise.all(ids1.map((ids) => itemsFor(ids)));
      const derived = await this._followRules(label, [...new Map(itemsList.flat().map((x) => [x.id, x.cfg])), ...also.filter((x) => x.cfg).map((x) => [x.id, x.cfg])],
        list.flatMap((c) => Object.keys(c.start || {}).concat((c.expect || []).flatMap((x) => (x ? [x.id, x.other] : [])))).concat(also.flatMap((x) => x.reads || [])), this._hass.states);
      const resolve = (ref) => { if (ref.startsWith('device:')) return this._ents.filter((e) => e.device_id === ref.slice(7)).map((e) => e.entity_id); const t = this._tgt.get(ref); return t ? t.entities : []; };
      const o = { bench: this._bench, given: true, states: this._hass.states, tz: this._hass.config && this._hass.config.time_zone, haVersion: this._hass.config && this._hass.config.version, resolve,
        fetch: (id) => this._fetchConfig(id), name: (id) => this._boxName(id), condText: (c) => condText(c, ...this._condWords()),
        entityOf: (x) => this._entOfReg(x), scene: (id) => this._sceneCfg(id), derived };
      const of = async (items, w = {}) => {
        const cfgs = items.map((x) => x.cfg);
        return Object.assign({ items, ids: (w.ids || items.map((x) => x.id)).filter((id) => /^(automation|script)\./.test(id)), devMqtt: (await this._devTrigs(this._devIdsIn(cfgs, true), true)).mqtt, zwave: await this._zwFor(this._zwDevIds(cfgs)), devOf: (e) => this._devOfEnt(e) }, o);
      };
      return { items: itemsList, ids: ids1, of };
    },
    _checkProblems(label) {
      const res = this._checkResOf(label);
      return this._checksOf(label).filter((c) => res.has(c.id) && howStands(res.get(c.id)) !== 'ok').map((c) => {
        const x = res.get(c.id), it = { ref: 'check:' + c.id, by: [], name: c.name, detail: this._checkWhy(c, x) };
        return howStands(x) === 'unsure' ? Object.assign({ sev: 'warn', kind: 'c_unsure', uncap: !!x.uncap }, it) : Object.assign({ sev: 'error', kind: 'c_failed' }, it);
      });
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
      this._checkEditLists();
      if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(!!this._dw.state.dismissed);
      // (0.37.0) the count on the function's Problems tab follows, whichever of its tabs shows
      else this._inspFnRefresh();
    },
    // a check played in the sandbox, step by step on the board: its states, its clock, its steps, its answers
    // a check's steps played in the sandbox, one after the other. pause: with a moment between them, to be watched.
    // → the check, or null when the sandbox was left before the end
    // (id: a saved check's, or a check itself that isn't saved: a variation of one; from: where its ← goes back to)
    async _checkPlay(id, pause, from) {
      const label = this._data.ui.current, c = id && typeof id === 'object' ? id : this._checksOf(label).find((x) => x.id === id);
      if (!c || !this._model) return null;
      if (this._sbxOn()) this._closeDrawer();
      await this._openSandbox({ check: c, from });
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
    // (0.39.0b9) a recording is of the check it was begun for, as that was then: changed meanwhile (on another board, say), it isn't
    // saved over without being asked
    async _checkAgain(id, from) {
      const label = this._data.ui.current, on = this._checkMark(label, id), was = this._checksOf(label).find((x) => x.id === id);
      if (!was) return;
      // (0.39.0b16) one from an earlier version says nothing of since when things were so: that is filled in, and told in the dialog
      const { start, filled } = startAgain(was.start, this._hass.states, Date.now()), c = await this._checkPlay(Object.assign({}, was, { start }), 0, from);
      if (c && this._sbxOn()) this._checkSaveDlg({ label, id, on, c, filled });
    },
    async _checkReplay(id, from) {
      const c = await this._checkPlay(id, 300, from);
      if (c) this._toast(T('chk_replayed', { name: c.name }));
    },
    // (0.39.0b3) from a check into Explore: its steps are played, and the look starts from where they leave the home
    // ("Start from: the things done here"), so what is found is found from a scenario already known
    async _checkExplore(id, from) {
      if (!(await this._checkPlay(id, 0, from))) return;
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
    // the list's count for a function: { e, w } (errors, warnings), once counted; ce, cw: how many of each are saved checks that
    // failed, or can't tell
    // (0.39.0) what is not as usual counts with what is worth a look, wherever a function's problems are counted
    _probCount(label) {
      const p = this._probs.get(label), l = this._earlyList(label).length;
      return p || l ? Object.assign({ ce: 0, cw: 0 }, p, { e: p ? p.e : 0, w: (p ? p.w : 0) + l }) : null;
    },
    _noteProblems(label, problems) {
      // (0.39.0) what is not as usual counts with them: asked for when a function's problems are first known (one question, kept)
      this._earlyPrime();
      const n = (is) => problems.filter(is).length, e = n((p) => p.sev === 'error'), now = { e, w: problems.length - e, ce: n((p) => p.kind === 'c_failed'), cw: n((p) => p.kind === 'c_unsure') }, was = this._probs.get(label);
      this._probs.set(label, now);
      if (!was || Object.keys(now).some((k) => was[k] !== now[k])) this._renderList();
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
    // ... in lines, for a row (0.39.0b10): what happens to what, and when; then each automation with what it does. (One sentence had
    // the two names, the two actions and the start in it, and was read twice)
    _conflictHead(c) { const what = `<b title="${esc(c.entity)}">${esc(this._nameOf(c.entity))}</b>`, cause = esc(this._causesText(c)); return c.how === 'values' ? T('conf_head_values', { what, cause }) : T('conf_head', { what, cause }); },
    _conflictWho(c, where) {
      return [c.a, c.b].map((x) => { const w = where ? where(x.who) : ''; return `<span class="cflw"><b title="${esc(x.who)}">${esc(this._nameOf(x.who))}</b> ${c.how === 'values' ? T('conf_sets', { v: esc(this._fmtState(c.entity, x.value)) }) : esc(this._svcWord(x.svc))}${w ? ` <span class="muted">· ${esc(w)}</span>` : ''}</span>`; }).join('');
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
        if (/^c_/.test(p.kind)) all.push(mk({ act: 'chk-replay' }, 'mdi:flask-outline', T('replay'), { id: p.ref.slice(6) }, { title: T('chk_replay_t'), label: T('chk_replay_a', { name: p.name }) }));
        if (!p.by.length && /^(automation|script)\./.test(p.ref)) all.push(mk({ act: 'prob-open' }, 'mdi:pencil-outline', T('prob_edit', { name: plain(p.ref) }), { key: p.ref }));
        const show = showKey ? mk({ act: 'prob-go' }, 'mdi:crosshairs-gps', T('prob_show'), { key: showKey }) : null;
        const first = p.conf ? null : all.length ? all.shift() : show;
        if (show && first !== show) all.unshift(show);
        const dis = this._ver ? null : dismissed ? mk({ act: 'pdis-back' }, 'mdi:eye-outline', T('prob_undismiss'), { k }, { label: T('prob_undismiss_a', { what }) })
          : mk({ act: 'pdis' }, 'mdi:eye-off-outline', T('prob_dismiss'), { k }, { title: T('prob_dismiss_t'), label: T('prob_dismiss_a', { what }) });
        if (!this._ver && !p.conf) all.push(mk({ act: 'pdis-ever' }, 'mdi:cancel', T('prob_ignore'), { k }, { title: T('prob_ignore_t') }));
        this._probMore.set(k, all);
        // (0.39.0b10) a failed check leads with what is wrong, and then says in which check
        const chk = /^c_/.test(p.kind), cfl = p.conf && !this._ver && (!dismissed || this._cflMeant(p.conf)) ? this._cflActs(p.conf) : null;
        const acts1 = cfl ? cfl.slice(0, 1) : [first && btn({ kind: 'secondary', act: first.act, icon: first.icon, text: first.text, data: first.data, title: first.title, label: first.label })];
        return result({
          key: 'p-' + k, how: p.kind === 'c_failed' ? 'bad' : p.kind === 'c_unsure' ? 'unsure' : p.sev === 'error' ? 'broken' : 'look', cls: `prow p-${p.sev}`,
          title: `<span class="ptxt">${p.conf ? this._cflTag(p.conf) + ' ' + this._conflictHead(p.conf) : chk ? (p.kind === 'c_unsure' ? T('chk_unsure_w') + ': ' : '') + esc(p.detail) : this._probText(p)}</span>`,
          say: (chk ? T('prob_c_in', { name: esc(p.name) }) : '') + (p.conf && this._cflMeant(p.conf) ? `<span class="cflm">${esc(this._cflMeantText(this._cflMeant(p.conf)))}</span> ` : '') + (p.conf ? this._conflictWho(p.conf) : '') + (p.by.length ? `<span class="pby">${T('prob_in')} ${p.by.map((b) => `<button class="lnk" data-act="prob-go" data-key="${esc(b)}">${nm(b)}</button>`).join(', ')}</span>` : ''),
          // (one dismissed here before there was a word for the home is still brought back here)
          actions: acts1, apart: cfl ? cfl.slice(1) : [dis && b2(dis)], more: moreBtn(k, what, all),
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
      // (nothing found: what was looked at is said with it)
      const emptyMsg = dismissed ? `<p class="muted pad">${T('prob_none_dismissed')}</p>` : `<div class="pnone"><p>${sign(earlySec ? 'look' : 'ok')}<span>${earlySec ? T('prob_none_but') : T('prob_none')}</span></p>${evid(T('prob_none_what'))}</div>`;
      const home = !dismissed && !this._ver ? `<div class="pother"><button class="lnk" data-act="hh-open"><ha-icon icon="mdi:heart-pulse"></ha-icon>${T('prob_home_health')}</button></div>` : '';
      // (0.37.0) Problems is a tab of the function's own panel, under the function's name
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${dismissed ? T('prob_dismissed_title', { fnName: esc(this._fnName(label)) }) : esc(this._fnName(label))}</span>${helpBtn('problems', T('prob_chip_h'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspFnBarHtml('problems')
        + `<div class="probs">${dismissed ? lead(T('prob_dismissed_note'), { phone: this._compact, full: !ps.length, cls: 'vnote' }) : ps.some((p) => canReplace(p)) ? lead(T('prob_note'), { phone: this._compact, cls: 'vnote' }) : ''}${ps.length ? `<div class="plist">${ps.map(probRow).join('')}</div>` : emptyMsg}${other ? `<div class="pother">${other}</div>` : ''}${earlySec}${trueSec}${parkSec}${home}</div>`);
      this._fitLitbar && this._fitLitbar();
    },

};
