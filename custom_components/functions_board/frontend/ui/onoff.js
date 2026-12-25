import { errText, esc, offWords, onState, P, snapOn, T } from '../lib/index.js';

export const onoffPart = {
    /* ======================================================================================================
       part: onoff: which of the function's automations are on, and the function's Pause: read, said and switched. The
       integration does the switching and keeps the pause; this asks for it and shows what it says.
       ====================================================================================================== */

    _isOn(id) { const st = this._hass.states[id]; return !!st && st.state === 'on'; },
    // (0.37.2, N46) on, off, or neither (null: unavailable, unknown, no state): one that is neither isn't counted as off
    _onOff(id) { const st = this._hass.states[id]; return st && st.state === 'on' ? true : st && st.state === 'off' ? false : null; },
    _pauseState() {
      const m = this._model;
      if (!m) return null;
      const ids = [...m.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key);
      const pause = this._pauseOf(m.label);
      if (!ids.length && !pause.paused) return null;
      return { ids, pause };
    },
    // (0.38.0rc11) Every function's pause, as the integration keeps it (pause.py): read when the board starts, when the
    // integration says it changed, and after this board's own choices. The board works nothing out: a function is paused
    // while it has a hold, and what waits for its Resume is what the integration says waits
    async _pausesRead() {
      if (this._storeMode !== 'shared') return;
      const r = await this._ws({ type: 'functions_board/pause_state' }, { optional: 'an integration updated and not restarted yet has no such command', fallback: null });
      this._pauses = (r && r.functions) || {};
    },
    _pauseOf(label) { return (this._pauses || {})[label] || { paused: false, holds: [], held_by: [], waiting: [], pending: [], members: [] }; },
    async _pausesHeard() {
      await this._pausesRead();
      if (!this._$ || !this._data) return;
      this._renderPause(); this._renderList();
    },
    // (0.37.0b8) How many of the open function's automations are off, beside its name, in the words its Home card uses:
    // a count ("Paused" only while somebody pauses it: _offSay). Only automations
    // Home Assistant has a state for; not in a version tab, which shows what was saved, not what is on now.
    _offState() {
      const p = this._ver ? null : this._pauseState();
      if (!p) return null;
      // (0.37.2, N46) one unavailable is neither: said apart, not counted as off
      const ids = p.ids.filter((id) => this._hass.states[id]), known = ids.filter((id) => this._onOff(id) != null);
      const off = known.filter((id) => !this._onOff(id)), na = ids.filter((id) => this._onOff(id) == null);
      return off.length || na.length ? { n: known.length, off, na } : null;
    },
    // (0.37.0) where the function's automations stand (lib/home.js onState) against what is defined for them: all on,
    // the board's own Pause, or the version the function was last saved as or made from (which says which were on)
    _onNow() {
      const p = this._ver ? null : this._pauseState();
      if (!p) return null;
      const now = {}, label = this._model.label, ref = this._onRef && this._onRef.label === label ? this._onRef : null;
      // (0.38.0rc4, D01) which automations the version means is worked out on the registry held now, never kept from when
      // the version was read: one renamed since is found where it is, and another given its entity id is no part of it
      if (ref && ref.snap) ref.on = snapOn(ref.snap, (k, it) => this._liveOf(k, it));
      p.ids.forEach((id) => { if (this._hass.states[id]) now[id] = this._onOff(id); });
      // (ids: the ones on or off, what Pause, Resume and the choices act on; one unavailable is left alone)
      return Object.assign(onState(now, p.pause, ref && ref.on), { ids: Object.keys(now).filter((k) => now[k] != null), ref, label, by: this._heldBy(p.pause) });
    },
    // ... that version, read once it's needed (some are off) and again after a version is saved, made active or deleted
    async _onRefLoad(label) {
      if (this._onRefBusy === label) return;
      this._onRefBusy = label;
      const ref = { label, id: null, name: '', on: null };
      try {
        const { vs, made } = await this._verListAll(label), v = (made && vs.find((x) => x.id === made.id)) || vs[vs.length - 1] || null;
        // (0.37.1, N35) by the entity ids they have now: one renamed since is still the version's
        // (0.38.0rc4, D01: the version is kept, and who it means is asked of the registry each time, in _onNow)
        if (v) Object.assign(ref, { id: v.id, name: v.name, snap: await this._verSnapOf(label, v) });
      } catch (e) { /* its calls reported their own failure: there is no version to go by */ }
      this._onRefBusy = null;
      this._onRef = ref;
      if (this._model && this._model.label === label) this._renderPause();
    },
    _onRefDrop(label) { if (this._onRef && this._onRef.label === label) { this._onRef = null; this._renderPause(); } },
    // (0.38.0rc25) ... in words, or null with nothing to say: Paused while somebody pauses it (as its Home card says; with
    // how many are on all the same, turned on by hand), else how many are off. s: where they stand (_onNow)
    _offSay(s) {
      if (!s) return null;
      const o = this._offState();
      if (s.state === 'paused') {
        const na = s.na ? P('home_na', s.na) : '';
        return { cls: ' pz', icon: 'mdi:pause-circle-outline', words: [s.on ? T('off_paused_on', { k: s.on, n: s.n }) : T('home_paused'), na].filter(Boolean).join(' · '), short: T('home_paused'), title: T('paused_by', { by: s.by }), list: !!o };
      }
      if (!o) return null;
      const saved = s.state === 'saved';
      return { cls: '', icon: 'mdi:power-off', words: offWords(o.off.length, o.n, o.na.length) + (saved ? T('off_as_saved') + (s.added ? P('off_as_saved_new', s.added) : '') : ''),
        short: !o.off.length ? P('home_na', o.na.length) : o.off.length >= o.n ? T('off_short_all') : T('off_short', { k: o.off.length, n: o.n }),
        title: saved ? T('off_chip_saved_t', { name: s.ref.name }) : T('off_chip_t'), list: true };
    },
    _offChip(x = this._offSay(this._onNow())) {
      const at = x && `class="offchip${x.cls}" data-short="${esc(x.short)}" title="${esc(x.title)}"`, inner = x && `<ha-icon icon="${x.icon}"></ha-icon><span>${esc(x.words)}</span>`;
      // (paused with every one of them on again by hand: there is no list of which are off)
      return `<span class="offslot" data-sig="${esc(JSON.stringify(x))}">${!x ? '' : x.list ? `<button ${at} data-act="off-list" aria-haspopup="menu">${inner}</button>` : `<span ${at}>${inner}</span>`}</span>`;
    },
    // ... kept in step as automations are turned on and off (from _renderPause, which every state change reaches)
    _renderOff(s) {
      const slot = this._$.title.querySelector('.offslot');
      if (!slot) return;
      const x = this._offSay(s);
      if (slot.dataset.sig !== JSON.stringify(x)) slot.outerHTML = this._offChip(x);
      // (0.37.0rc3) the Versions panel says whether on and off are as the active version has them: it follows too
      this._verOnFollow();
    },
    // which they are: a menu, each one going to its box
    _offList(el) {
      const o = this._offState();
      if (o) this._menu(el, o.off.map((id) => ({ act: 'off-pick', icon: 'mdi:robot-off-outline', text: this._boxName(id), data: { k: id } }))
        .concat(o.na.map((id) => ({ act: 'off-pick', icon: 'mdi:help-circle-outline', text: T('off_na_item', { name: this._boxName(id) }), data: { k: id } }))), T('off_menu'));
    },
    // The toolbar's button says what can be done from where the automations stand: Pause while they are all on (or as
    // a saved version has them, with some on); Resume only while the board's own Pause holds, since that is the one
    // thing Resume can mean; otherwise (some off in no arrangement anyone defined, or all off with no Pause) it says so
    // and opens the choices.
    _pauseMode(s) { return s.state === 'paused' ? 'resume' : s.state === 'on' || (s.state === 'saved' && s.on > 0) ? 'pause' : 'menu'; },
    _renderPause() {
      const b = this._$.pause, s = this._onNow();
      // which version to go by is read once some are off
      if (s && s.off && !s.ref) this._onRefLoad(s.label);
      this._renderOff(s);
      if (!s || (!s.n && s.state !== 'paused')) { b.hidden = true; return; }
      b.hidden = false;
      if (b.dataset.confirm) return;
      const mode = this._pauseMode(s), sig = [mode, s.on, s.n, s.back.length, s.state, s.by, s.ref ? s.ref.id : ''].join('/');
      if (b.dataset.sig === sig) return;
      b.dataset.sig = sig;
      const icon = mode === 'resume' ? 'mdi:play-circle-outline' : mode === 'pause' ? 'mdi:pause-circle-outline' : s.on ? 'mdi:circle-half-full' : 'mdi:power-off';
      b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${mode === 'resume' ? T('resume_2') : mode === 'pause' ? T('pause') : s.on ? T('on_partly') : T('on_none')}</span>`;
      if (mode === 'menu') b.setAttribute('aria-haspopup', 'menu'); else b.removeAttribute('aria-haspopup');
      b.dataset.mode = mode;
      b.title = mode === 'resume' ? (s.back.length ? T('turn_back_on_the_that', { count: P('n_automations', s.back.length) }) : T('end_pause_t')) + ' ' + T('paused_by', { by: s.by })
        : mode === 'menu' ? (s.on ? T('on_partly_t', { on: s.on, n: s.n }) : T('on_none_t'))
          : T('turn_off_the_that_are', { on: P('n_automations', s.on) });
    },
    // the choices when the automations are in no defined arrangement: each one a step Undo takes back
    _onMenu(b, s) {
      const items = [], to = s.toRef;
      if (s.off) items.push({ act: 'on-all', icon: 'mdi:play-circle-outline', text: P('on_m_all', s.off) });
      if (to && (to.on.length || to.off.length)) items.push({ act: 'on-ref', icon: 'mdi:history', text: to.on.length && to.off.length ? T('on_m_ref_both', { name: s.ref.name, on: to.on.length, off: to.off.length }) : to.on.length ? T('on_m_ref_on', { name: s.ref.name, n: to.on.length }) : T('on_m_ref_off', { name: s.ref.name, n: to.off.length }) });
      if (s.on) items.push({ act: 'on-pause', icon: 'mdi:pause-circle-outline', text: P('on_m_pause', s.on) });
      if (s.state !== 'saved') items.push({ sep: true }, { act: 'on-save', icon: 'mdi:content-save-outline', text: T('on_m_save') });
      this._menu(b, items, T('on_menu', { on: s.on, n: s.n }));
    },
    // (0.38.0rc7) The toolbar's Pause, Resume, all on and "as a version has them" are the integration's engine's (one
    // implementation, the same as Home Assistant's Pause switch and the pause and resume actions): the board asks, and
    // the engine turns each automation on or off by who it is, keeps the pause (pause.py), and keeps what it did. Undo asks
    // the engine to take that back (only what is still as it left it). Before, the board did this itself through the
    // Recorder, with its own copy of the rules (rc4's D01 was a fault in that copy).
    async _onDo(what, to) {
      this._closeMenu();
      const s = this._onNow(), label = s && s.label;
      if (!s) return;
      if (what === 'save') { this._openVersions(); return; }
      if (this._sbxOn()) { this._toast(T('sbx_no_pause')); return; }
      const name = this._fnName(label);
      let ask = null, text = '', said = null;
      if (what === 'all') { ask = { what: 'all' }; text = T('on_all_step', { name }); said = (r) => T('turned_on', { total: P('n_automations', r.on.length) }); }
      else if (what === 'ref' && s.ref && s.ref.id) { ask = { what: 'version', version_id: s.ref.id }; text = T('on_ref_step', { name, version: s.ref.name }); said = () => T('on_ref_done', { version: s.ref.name }); }
      // (0.37.0rc3) as a version named by the Versions panel has them (the active one, whose on and off alone differ)
      else if (what === 'ver' && to && to.id) { ask = { what: 'version', version_id: to.id }; text = T('on_ref_step', { name, version: to.name }); said = () => T('on_ref_done', { version: to.name }); }
      else if (what === 'back') { ask = { what: 'resume' }; text = T('resume', { name }); said = (r) => T('resumed_back_on', { count: P('n_automations', r.on.length) }); }
      else if (what === 'pause') { ask = { what: 'pause' }; text = T('pause_2', { name }); said = (r) => T('paused_off_until_you_resume', { count: P('n_automations', r.off.length) }); }
      else return;
      let r = null;
      try { r = await this._w.engine('functions_board/fn_onoff', Object.assign({ label, client: this._client() }, ask)); }
      catch (e) { this._toast(T('on_not_done', { e: errText(e) })); delete this._$.pause.dataset.sig; this._renderPause(); return; }
      await this._pausesRead();
      const kept = this._onStep(r.op, label, text);
      // (rc8, R7-07) what is unavailable stays paused, and a pause an automation held is ended too: both said
      const waiting = r.waiting || [], released = r.released || [], na = (r.skipped || []).filter((x) => x.why === 'unavailable').map((x) => x.name), far = r.elsewhere || [];
      // (rc9, R8-08) one the version has that is unavailable is said, as a version not all made
      // (rc10, R9-04) what another function's pause holds waits for its Resume
      const more = [far.length ? T('on_held_elsewhere', { names: far.map((x) => x.name).join(', '), by: [...new Set(far.map((x) => x.by))].join(', ') }) : '', waiting.length ? T('on_waiting', { names: this._onNames(waiting) }) : '', na.length ? T('on_skipped_na', { names: na.slice(0, 3).join(', ') + (na.length > 3 ? ' …' : '') }) : '', released.length ? T('on_released', { names: released.join(', ') }) : ''].filter(Boolean);
      if (!r.not.length && !waiting.length && !na.length && !far.length) this._toast([said(r)].concat(more).join(' '));
      else this._toast([r.not.length ? this._switchSaid({ n: r.on.length + r.off.length, not: r.not, why: r.why }) : said(r)].concat(more).join(' '), kept ? [{ text: T('undo'), fn: () => this._undoThis(kept) }] : undefined);
      delete this._$.pause.dataset.sig; this._renderPause();
    },
    // ... as an undo step: what the engine kept of it, taken back or done again by the engine, each only while it is as
    // this left it (the check asks first, nothing changed; Undo anyway does what still is)
    _onStep(op, label, text) {
      if (!op) return null;
      const def = { label, text, check: (dir) => this._onCheck(op, dir), undo: () => this._onBack(op, 'undo', label, def), redo: () => this._onBack(op, 'redo', label, def) };
      this._history(this._rec().wrap(def));
      // (the step this made, for the message's own Undo: the last in history, unless a version tab kept it out)
      const top = this._undoStack[this._undoStack.length - 1];
      return top && top.text === text && top.label === label ? top : null;
    },
    async _onCheck(op, dir) {
      const r = await this._ws({ type: 'functions_board/fn_onoff_check', op, dir }, { optional: 'gone after a restart: Undo itself says so', fallback: null });
      return !r || (!r.changed.length && !r.paused_changed);
    },
    async _onBack(op, dir, label, def) {
      const r = await this._w.engine('functions_board/fn_onoff_back', { op, dir });
      await this._pausesRead();
      delete this._$.pause.dataset.sig; this._renderPause();
      // (rc9) another's hold keeps off what this would turn on; what is unavailable waits; all changed since: nothing to do.
      // (rc11) what didn't switch the integration asks again itself, a while later
      const held = r.held || [], waiting = r.waiting || [], far = r.elsewhere || [];
      const said = [r.changed.length ? T('on_back_left', { names: this._onNames(r.changed) }) : '', r.not.length ? T('on_back_not', { names: this._onNames(r.not) }) : '',
        held.length ? T('on_back_held', { by: (r.held_by || []).join(', '), names: this._onNames(held) }) : '', waiting.length ? T('on_back_waiting', { names: this._onNames(waiting) }) : '',
        far.length ? T('on_held_elsewhere', { names: far.map((x) => x.name).join(', '), by: [...new Set(far.map((x) => x.by))].join(', ') }) : '',
        !r.done.length && !r.not.length && !r.changed.length && !held.length && !waiting.length && !far.length ? T('on_back_nothing') : ''].filter(Boolean);
      if (said.length && def.say) def.say(said.join(' '));
    },
    // who holds a pause, in words (the integration's: an automation by its name, else the hold); a person in the board's
    _heldBy(p) { return p.holds.map((h, i) => (h === '@person' ? T('a_person') : (p.held_by || [])[i] || h)).join(', '); },
    _onNames(ids) { return ids.slice(0, 3).map((id) => this._nameOf(id)).join(', ') + (ids.length > 3 ? ' …' : ''); },
    // ... in words, when it wasn't all of them
    _switchSaid(sw) {
      const first = sw.not.slice(0, 3).map((id) => this._nameOf(id)).join(', '), names = sw.not.length > 3 ? T('and_more_2', { names: first, n: sw.not.length - 3 }) : first;
      return [P('on_part', sw.n, { total: sw.n + sw.not.length }), sw.not.length ? T('on_part_not', { names }) : '', sw.why || ''].filter(Boolean).join(' ');
    },
    _pause(b) {
      const s = this._onNow();
      if (!s) return undefined;
      const mode = this._pauseMode(s);
      if (mode === 'menu') { this._onMenu(b, s); return undefined; }
      if (this._sbxOn()) { this._toast(T('sbx_no_pause')); return undefined; }
      // (0.37.1) both are _onDo's: one way to switch a function's automations, recorded as what each did
      if (mode === 'resume') return this._twoStep(b, s.back.length ? T('turn_on_2', { count: P('n_automations', s.back.length), by: s.by }) : T('end_pause_2', { by: s.by }), () => this._onDo('back'));
      return this._twoStep(b, T('turn_off_and_stop_runs', { count: P('n_automations', s.ids.filter((id) => this._isOn(id)).length) }), () => this._onDo('pause'));
    },
};
