import { errText, FN_RULES_ID, isUnsure, overSaid, SAVE_RETRY_MAX, SAVE_RETRY_MS, T } from '../lib/index.js';

export const savedPart = {
    /* ======================================================================================================
       part: saved: what the board keeps of its own (its functions, their layouts, saved checks and rules), changed, saved, and
       taken in from another board. How it is asked for is lib/boardsync.js's; this is what the page does around it. Two ways in:
        - _boardChange(parts, …): saved checks and rules, and what goes with them. Asked of the integration as one change, all of it
          or none; the page has it when the answer is there, with its Undo, and nothing says "saved" before that;
        - _save(): what a person does on the board all the time (a box moved): it shows at once and is written a moment later.
       Owns _savePending, _saveChain, _saveFails (PARTS): only its own methods use them; the other parts ask its methods.
       ====================================================================================================== */
    plug() { return { state: () => { this._savePending = false; this._saveChain = null; this._saveFails = 0; } }; },

    // a function's saved checks. (All kept with them: the record of its own rules too, FN_RULES_ID, never a check)
    _checksOf(label) { return this._checksAll(label).filter((c) => c.id !== FN_RULES_ID); },
    _checksAll(label) { return (!label || (this._ver && this._ver.label === label) || !this._data.checks ? null : this._data.checks[label]) || []; },
    // the mark a check (or the rules) was read with, as this board has it now: what a change to it names (null: it isn't there)
    _checkMark(label, id) { return (this._sync.marks[label] || {})[id] || null; },
    // (rc21) the saved checks couldn't be read: asked again, where they would be shown. True when they are read
    async _checksRead() {
      if (!this._sync.unread) return true;
      const ok = await this._sync.checksRead(this._data);
      if (ok) this._boardMoved([this._data.ui.current]);
      return ok;
    },

    // ---- (0.39.0b9) a change in parts (BoardSync.change), and its undo step. label, text: the step's; rec: a change set this is
    // part of (its caller makes the step), at: where in it its step goes; force: over whatever is there now; now: on the disk
    // before it counts as done
    // → { ok: true, res, step }, or { ok: false, why: 'changed' | 'over' | 'bad' | 'lost', said: why in words, res }
    async _boardChange(parts, { label, text, rec = null, at = null, force = false, now = false } = {}) {
      const mine = rec || this._rec();
      try {
        const res = await mine.board((p, o) => this._boardAsk(p, now ? Object.assign({ now }, o) : o), parts, { force, at });
        if (!res.done) return { ok: false, res, why: res.changed ? 'changed' : res.over ? 'over' : 'bad', said: res.changed ? T('bd_changed') : res.over ? T('bd_over', { what: overSaid(res.over) }) : T('bd_bad', { why: ((res.bad || [])[0] || {}).why || '' }) };
        return { ok: true, res, step: rec ? null : this._keep(mine, { label, text }) };
      } catch (e) { return { ok: false, why: 'lost', said: isUnsure(e) ? T('bd_lost') : T('bd_failed', { message: errText(e) }) }; }
    },
    // one of them asked for (the first time, its Undo, its Redo): whatever shows what it changed is drawn again
    async _boardAsk(parts, o) {
      // (a layout is named by the revision it was read at: what waits to be written of it goes first)
      if (!o.dry && parts.some((p) => p.op === 'layout')) await this._savedNow();
      const r = await this._sync.change(this._data, parts, o);
      if (o.dry) return r;
      if (r.here) this._save();
      // (the function that was open went with it: nothing asks for its board again, which would make it a new one)
      const cur = this._data.ui.current;
      if (r.functions && cur && !r.functions.includes(cur)) this._fnGone(cur);
      this._boardMoved([...new Set(parts.flatMap((p) => [p.label, p.into]).filter((l) => typeof l === 'string'))]);
      return r;
    },
    // a function's saved checks, its rules or how they came out are others now, whoever changed them: what shows them is drawn
    // again, and what has no answer yet for how it is now is run
    _boardMoved(labels) {
      const cur = this._data.ui.current;
      if (labels.includes(cur) && this._data.functions.includes(cur)) {
        this._checkViewsChanged(cur);
        if (this._sbx) this._renderSbx();
        this._checksSoon(cur);
      }
      this._answersMoved();
      // (another function's: counted again, its checks run as they are now)
      if (labels.some((l) => l !== cur && this._data.functions.includes(l))) this._clock.once('probscan2', 1500, () => this._scanProblems());
      this._pageRefresh();
    },
    // (0.39.0b9) what is kept on the screen as an answer goes by functions' checks and rules, the pieces in them and the configs, and
    // any of those may be another now: what is said of an edit (Compare, Edit's foot), of a version, of a check's variations. Each
    // knows what it is of (_checksMark, _checkWith) and asks again where that has moved; nothing else starts
    _answersMoved() { this._cmpChanged(); this._verChecksMoved(); this._varyMoved(); },
    // a function whose label has been gone from Home Assistant for 30 days (lib/labels.js): its layout and saved checks go as one
    // change, and then its saved versions
    async _boardForget(label) {
      if (this._sync.unread) return;
      const r = await this._sync.change(this._data, this._sync.allOf(this._data, label).concat({ op: 'layout', label, to: null }));
      if (r.done) await this._ws({ type: 'functions_board/version_delete', label, client: this._client() });
      if (r.here) this._save();
    },
    // a dialog that saves (its button is off until the action's promise settles: core's _busy): what wasn't saved is said in it,
    // still open with what was written, or, closed meanwhile, in a message. run() → _boardChange's answer, given back
    async _dlgSaves(run) {
      const m = this._$.modal, dlg = m.querySelector('.fbdlg'), here = () => !m.hidden && m.querySelector('.fbdlg') === dlg;
      const say = (x) => { const el = m.querySelector('.dval'); if (el) el.textContent = x; };
      say(T('bd_saving'));
      const r = await run();
      if (here()) say(r.ok ? '' : r.said); else if (!r.ok) this._toast(r.said);
      return r;
    },

    // ---- what is done on the board, written a moment later
    _save() {
      if (!this._data) return;
      this._savePending = true;
      // off the page, with its clock stopped, it's written at once: a write finishes wherever the board is
      if (!this._clock.running) { this._flushSave(); return; }
      this._clock.after('save', 700, () => this._doSave());
    },
    // a change made just before the tab closes or the page is left still gets written
    _flushSave() {
      if (!this._savePending || !this._data) return;
      this._clock.cancel('save');
      this._doSave();
    },
    // (0.38.0) Everything of the board's own data that waits to be written, written and waited for: the integration
    // reads a function's layout and checks itself now (a version saved, a version planned), so what it reads must be
    // what this board shows. A write that failed is still pending afterwards (_doSave tries again): it is said there
    async _savedNow() {
      this._flushSave();
      await (this._saveChain || Promise.resolve());
    },
    // ... and the other way round: what the integration wrote of the board's own data (a version made active puts
    // its layout and saved checks back) taken in now, not when its notice arrives
    async _sharedNow() {
      if (this._storeMode !== 'shared' || !this._data) return;
      const asked = this._store.stamp();
      const r = await this._sync.takeRemote(this._data);
      this._store.put('data', true, asked);
      if (r && r.setUp != null) this._setUp = r.setUp;
    },
    _doSave() {
      this._savePending = false;
      this._clock.cancel('save-retry');
      // one write at a time, each looking at the data as it is when its turn comes
      this._saveChain = (this._saveChain || Promise.resolve()).then(() => this._writeNow()).then(() => { this._saveFails = 0; }, (e) => {
        // (0.36.7, C02) what failed is still to be written (BoardSync noted only it as not stored): it stays pending, is
        // tried again after a pause that grows (2 s, 4 s … a minute), at once when the connection comes back
        // (_catchUp), and when the page is left. Said once, not at every try
        this._savePending = true;
        this._saveFails = (this._saveFails || 0) + 1;
        if (this._saveFails === 1) this._toast(T('could_not_save_the_layout', { message: errText(e) }) + ' ' + T('save_retry'));
        this._clock.after('save-retry', Math.min(SAVE_RETRY_MAX, SAVE_RETRY_MS * 2 ** (this._saveFails - 1)), () => { if (this._savePending) this._doSave(); });
      });
      return this._saveChain;
    },
    async _writeNow() {
      const told = await this._sync.write(this._data);
      for (const c of told) {
        // (0.36.5, B06) the list, stored with another board's changes meanwhile: taken in
        if (c.kind === 'functions') { this._renderList(); continue; }
        // (0.39.0b9) more than there can be: said once, in numbers, and not asked for again until it is something else (the same
        // refused write went again every minute, saying a layout "could not be saved")
        if (c.kind === 'refused') {
          const why = c.res.over ? overSaid(c.res.over) : ((c.res.bad || [])[0] || {}).why || '';
          this._toast(c.label ? T('bd_board_refused', { fnName: this._fnName(c.label), what: why }) : T('bd_list_refused', { what: why }));
          continue;
        }
        // another board saved this function's layout since this one read it: its version won
        if (c.kind !== 'taken') this._toast(T('was_rearranged_on_another_board', { fnName: this._fnName(c.label) }));
        if (this._model && this._model.label === c.label) this._placeSoon(() => { this._place(); this._render(); });
      }
      this._verOnFollow();
    },

    // ---- another open board (another admin, or this admin on another device), or the integration itself, changed something
    async _onShared(msg) {
      const d = msg || {};
      if (this._storeMode !== 'shared' || !this._data) return;
      // (0.38.0rc25) the integration turned off (or on again) while this page is open: it changes nothing meanwhile
      if (d.what === 'set_up') { this._setUp = !!d.on; return; }
      if (d.client && d.client === this._client()) return;
      if (!['versions', 'nodered', 'aside', 'log', 'pause', 'changed', 'results', 'undeployed'].includes(d.what)) this._snaps.heard();
      // another board read Node-RED: one showing older flows takes the new ones (only with Node-RED switched on)
      if (d.what === 'versions') { this._parkedStale(); if (this._dw.state && this._dw.state.mode === 'versions' && d.label === this._data.ui.current) this._renderVersions(); return; }
      // (0.38.0) the integration's engine: something parked, put back or kept (the lists that show them are read
      // again), a version made active somewhere else (by another board, or by Home Assistant itself: everything
      // held of the function is read again)
      if (d.what === 'parking' || d.what === 'kept') { this._parkedHeard(d); return; }
      // (0.38.0) when a function last changed, for Home's order by it
      if (d.what === 'changed') { if (d.label) { this._sync.changed = Object.assign({}, this._sync.changed, { [d.label]: d.at }); this._renderList(); } return; }
      // (a switch parks and puts back without a notice for each piece: what is parked is read again after it, on the
      // board that asked too)
      // (0.38.0rc11) a function paused, resumed, or what waits for its Resume: by this board, another, or Home Assistant
      if (d.what === 'pause') { this._pausesHeard(); return; }
      if (d.what === 'switch') { this._parkedHeard(d); this._switchHeard(d); return; }
      if (d.what === 'nodered') { this._nrTheirs(); return; }
      // (0.39.2) something edited, deployed or discarded on another device
      if (d.what === 'undeployed') { this._draftRead(); return; }
      // (0.39.0) something new in a function's list of changes
      if (d.what === 'log') { if (d.label === this._data.ui.current) this._dbgReload(); return; }
      // (0.37.0) another board dismissed a template that hasn't been true, or brought one back
      // (0.39.0) ... or something else set aside across the home
      if (d.what === 'aside') { this._ha.quiet(this._sync.asideRead().then(() => this._asideHeard()), 'what was set aside stays as it was read', null); return; }
      // (0.39.0b11) entities set up again: a helper's settings changed in its form, templates reloaded, MQTT's discovery. What one goes by
      // may be another now, and Home Assistant itself says nothing of it (ids: null for many)
      if (d.what === 'sources') { if (!d.ids || d.ids.some((id) => this._src.has(id) || (this._model && this._model.nodes.has(id)))) this._configChanged(); return; }
      // a function's saved checks or rules, or (0.39.0b9) how its checks came out on another board
      if ((d.what === 'checks' || d.what === 'results') && d.label) { if (await this._sync.takeRemoteChecks(this._data, d.label)) this._boardMoved([d.label]); return; }
      const act = this.shadowRoot.activeElement;
      if (this._drag || (act && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName))) {
        // finish what's in hand first; pick the change up shortly after
        this._clock.after('remote', 1500, () => this._onShared({ what: 'all' }));
        return;
      }
      try {
        await this._sharedNow();
        this._staleCheck();
        this._renderList();
        const cur = this._data.ui.current;
        if (cur && this._data.functions.includes(cur)) this._open(cur, true);
        // (its labels may be on their way: what moved them says so after this)
        else if (cur && !this._page) this._fnLeftSoon(2500);
      } catch (e) { /* keep what we have */ }
    },
};
