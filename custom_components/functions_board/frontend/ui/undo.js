import { errText, T } from '../lib/index.js';

export const undoPart = {
    /* ======================================================================================================
       part: undo: Undo and Redo: the steps kept, one taken back or done again, and a step of the layout's own. A step is made
       only in _history. What a step holds is a Recorder's (core's _rec and _keep).
       ====================================================================================================== */

    /* ---------- undo and redo: one stack per board session ---------- */
    // step: { label, text, undo(), redo(), check?(dir) } - check returns false when the item has changed
    // since the step (someone edited it elsewhere); the board then asks before overwriting
    _history(step) {
      if (this._ver) return;
      // (0.37.1, a third review: 12) each new step moves history on: an Undo or Redo whose check was still being
      // read when this came gives way (it would have popped this step and done its own)
      this._histGen = (this._histGen || 0) + 1;
      this._undoStack.push(step);
      if (this._undoStack.length > 50) this._undoStack.shift();
      this._redoStack = [];
      this._renderUndo();
    },
    // an undo step that turned out to change nothing (an editor session saved back to where it started), taken off the top
    _historyDrop(step) {
      if (this._undoStack[this._undoStack.length - 1] !== step) return;
      this._undoStack.pop();
      this._renderUndo();
    },
    // the step on top changed what it does (a later save in the same editor session): what was undone can't be redone now
    _historyAmend() {
      this._redoStack = [];
      this._renderUndo();
    },
    _renderUndo() {
      if (!this._$) return;
      const u = this._undoStack[this._undoStack.length - 1], r = this._redoStack[this._redoStack.length - 1];
      const ub = this._$.board.querySelector('[data-act="undo"]'), rb = this._$.board.querySelector('[data-act="redo"]');
      const key = /Mac|iPhone|iPad/.test(navigator.platform || '') ? T('cmd') : T('ctrl');
      if (ub) { ub.disabled = !u || this._undoBusy; ub.title = u ? T('undo_z', { text: u.text, key }) : T('nothing_to_undo'); }
      if (rb) { rb.disabled = !r || this._undoBusy; rb.title = r ? T('redo_shift_z', { text: r.text, key }) : T('nothing_to_redo'); }
    },
    // 0.24.0: on a narrow board (the toolbar a bar along the bottom) Undo and Redo sit at the top beside the
    // function's name, as in a phone's editors, so the bar keeps room for every tool with its word; wide, they're
    // back in the toolbar after Add. The same two buttons are moved: their state and listeners go with them.
    _placeUndo(narrow) {
      const $ = this._$, ub = $.board.querySelector('[data-act="undo"]'), rb = $.board.querySelector('[data-act="redo"]');
      if (!ub || !rb) return;
      if (narrow) { if (ub.parentNode !== $.urtop) $.urtop.append(ub, rb); return; }
      if (ub.parentNode === $.tools) return;
      const at = $.tools.querySelector('[data-act="layout-menu"]');
      $.tools.insertBefore(ub, at); $.tools.insertBefore(rb, at);
    },
    async _undo() { await this._step(this._undoStack, this._redoStack, 'undo'); },
    // a step is being taken back, or done again
    _undoing() { return !!this._undoBusy; },
    async _redo() { await this._step(this._redoStack, this._undoStack, 'redo'); },
    async _step(from, to, dir, anyway) {
      if (this._undoBusy) return;
      const st = from[from.length - 1];
      if (!st) return;
      // (0.37.1, a fourth review: 12) Undo anyway goes with the step it was offered for, as history was then: another
      // step on top, or one added since, and it does nothing (it took whatever was on top, unchecked)
      if (anyway && (st !== anyway.st || (this._histGen || 0) !== anyway.gen)) { this._toast(T('undo_moved_on', { text: anyway.st.text })); return; }
      // busy from the first await (0.22.2): a second Undo while the step's check reads Home Assistant took the same
      // step again and dropped the one under it
      this._undoBusy = true; this._renderUndo();
      if (anyway) this._confirmStep = true;
      const navBefore = this._navGen || 0, gen = this._histGen || 0;
      // (0.37.1, a third review: 12) still the step on top, with nothing new in history since it was picked
      const current = () => from[from.length - 1] === st && (this._histGen || 0) === gen;
      try {
        if (st.check && !this._confirmStep) {
          // (0.36.2, D15) a check that couldn't read refuses like one that found a change: it couldn't tell, and going
          // ahead on a guess could put back something over a change made elsewhere
          let ok = true, why = null;
          try { ok = await st.check(dir); } catch (e) { ok = false; why = e; }
          // (0.37.1, a fourth review: 12) a step that gave way while its check ran offers nothing to do anyway
          if (!ok && !current()) { this._toast(T('undo_moved_on', { text: st.text })); return; }
          if (!ok) {
            const msg = why ? T('undo_cant_check', { text: st.text, message: errText(why) }) : T('changed_since_somewhere_else', { text: st.text });
            this._toast(msg, [{ text: dir === 'undo' ? T('undo_anyway') : T('redo_anyway'), fn: () => this._step(from, to, dir, { st, gen }) }]);
            return;
          }
        }
        if (!current()) { this._toast(T('undo_moved_on', { text: st.text })); return; }
        from.pop();
        try {
          await st[dir]({ anyway: !!anyway });
          // (a step added meanwhile is the newest: this one's other way is gone, as with any new step)
          if ((this._histGen || 0) === gen) to.push(st);
          // (0.37.2) with what the step's own part has to say (st.said, set by it as it ran)
          this._toast((dir === 'undo' ? T('undone') : T('redone')) + st.text + (st.said ? ' ' + st.said : ''));
          st.said = null;
        } catch (e) {
          // no snapshot before it: nothing was changed, so the step stays where it was, to try again. (0.36.2, B05) a
          // recorder's step stays too, whatever stopped it: each of its writes knows whether it's been taken back, so
          // doing it again carries on with the rest (and says how far it got)
          if ((e && e.code === 'no_snapshot') || st.resumable) from.push(st);
          if (e && e.partial && e.partial.done) this._toast(T('undo_partial', { dir: dir === 'undo' ? T('undo') : T('redo'), text: st.text, done: e.partial.done, n: e.partial.n, message: errText(e) }));
          else this._toast(T('could_not', { dir, text: st.text, message: errText(e) }) + (st.resumable ? ' ' + T('undo_again') : ''));
        }
      } finally { this._undoBusy = false; if (anyway) this._confirmStep = false; this._renderUndo(); }
      this._renderList();
      // show the function the step changed (or what remains), unless the user navigated elsewhere while it ran
      if ((this._navGen || 0) === navBefore) {
        const target = (st.label && this._data.functions.includes(st.label)) ? st.label
          : (this._data.ui.current && this._data.functions.includes(this._data.ui.current)) ? this._data.ui.current
          : (this._data.functions[0] || null);
        this._data.ui.current = target;
        if (!target) { this._model = null; this._clearWorld(); this._renderHeader(); this._setEmpty(); }
        else if (!this._model || this._model.label !== target) await this._open(target, false);
        else { this._renderHeader(); this._placeSoon(() => { this._place(); this._render(); }); }
      } else if (this._model) this._placeSoon(() => { this._place(); this._render(); });
    },
    // layout steps: moving boxes, Arrange, frames and notes restore the function's previous layout
    _snap(label) { const L = this._layout(label); return JSON.stringify({ nodes: L.nodes, frames: L.frames, notes: L.notes, tools: L.tools || [], keep: L.keep || [], dir: L.dir || 'right', pins: L.pins || [], panel: L.panel || null }); },
    _layoutStep(label, before, text) {
      const after = this._snap(label);
      if (after === before) return;
      const apply = (j) => {
        const v = JSON.parse(j), L = this._layout(label), tools = JSON.stringify(L.tools || []) !== JSON.stringify(v.tools || []);
        L.nodes = v.nodes; L.frames = v.frames; L.notes = v.notes;
        if (v.tools && v.tools.length) L.tools = v.tools; else delete L.tools;
        if (v.keep && v.keep.length) L.keep = v.keep; else delete L.keep;
        if (v.dir === 'down') L.dir = 'down'; else delete L.dir;
        if (v.pins && v.pins.length) L.pins = v.pins; else delete L.pins;
        if (v.panel) L.panel = v.panel; else delete L.panel;
        this._save();
        if (this._dw.is('tune')) this._tuneDraw();
        // test buttons and monitors are boxes on the board: put them back or take them away too
        if (tools && this._model && this._model.label === label) { this._syncTools(); this._startMonitors(); }
      };
      // another board may have changed this layout since: ask before overwriting that
      const rec = this._rec();
      rec.note({ now: async () => this._snap(label), before, after, undo: async () => apply(before), redo: async () => apply(after) });
      this._keep(rec, { label, text });
    },
};
