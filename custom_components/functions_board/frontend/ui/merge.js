import { btn, dialog, dialogFoot, errText, esc, overSaid, P, T } from '../lib/index.js';

export const mergePart = {
    /* ======================================================================================================
       part: merge: functions merged into one of them (0.39.0b4, asked for in Sort into functions). A dialog asks which one stays.
       What comes with the others, what can't, what doesn't fit and what stands in the way is the integration's plan (merging.py,
       0.39.0b9), read again each time another is chosen; the person's yes hands that plan back, and the integration does it as one
       piece of work. The page shows it, and adds the pieces of the groups ticked with them. Owns _mrg (PARTS):
         _mrg  { fns: [{ label, name, count }], groups: [{ name, ids }], cats, keep: how the groups' pieces are added, done: what to do
                 when it is over, into, seq, phase: read | ok | err | busy, plan, why }
       ====================================================================================================== */
    plug() {
      return {
        state: () => { this._mrg = null; },
        actions: {
          'merge-go': () => this._mergeGo(),
          'merge-read': () => this._mergeRead(),
        },
        change: (t) => { const M = this._mrg; if (!t.dataset || t.dataset.mstay == null) return false; if (M && M.phase !== 'busy') { M.into = t.dataset.mstay; this._ha.quiet(this._mergeRead(), 'the dialog says why, with a way to try again', null); } return true; },
      };
    },
    // o: { fns, groups, cats, keep, done }. The one with most in it stays, unless another is chosen
    async _mergeAsk(o) {
      this._mrg = Object.assign({ into: o.fns.slice().sort((a, b) => b.n - a.n)[0].label, seq: 0, phase: 'read', plan: null, why: '' }, o);
      await this._mergeRead();
    },
    async _mergeRead(why = '') {
      const M = this._mrg, seq = ++M.seq;
      Object.assign(M, { phase: 'read', plan: null, why });
      this._mergeDraw();
      // (the plan is of what is kept: what waits to be written of a layout goes first)
      await this._savedNow();
      let plan = null, err = '';
      try { plan = await this._ws({ type: 'functions_board/fn_merge_plan', into: M.into, from: M.fns.map((f) => f.label).filter((l) => l !== M.into) }); } catch (e) { err = errText(e); }
      if (this._mrg !== M || M.seq !== seq) return;
      Object.assign(M, plan ? { phase: 'ok', plan } : { phase: 'err', why: T('mgm_unread', { why: err }) });
      this._mergeDraw();
    },
    // what stands in the way of the merge as chosen, one line each
    _mergeBlocks(plan) {
      const of = (k) => plan.from.filter((x) => (Array.isArray(x[k]) ? x[k].length : x[k])), names = (l) => l.map((x) => x.name).join(', ');
      return [of('paused').length ? T('mgm_no_paused', { names: names(of('paused')) }) : '',
        ...of('parked').map((x) => P('mgm_no_parked', x.parked.length, { name: x.name, list: this._mergeList(x.parked) })),
        ...of('named').map((x) => P('mgm_no_named', x.named.length, { list: this._mergeList(x.named), name: x.name, into: plan.into.name })),
        plan.over.length ? T('mgm_no_room', { what: overSaid(plan.over) }) : '',
        plan.bad.length ? T('bd_bad', { why: plan.bad[0].why }) : ''].filter(Boolean);
    },
    _mergeList(l) { return l.slice(0, 4).join(', ') + (l.length > 4 ? T('and_more', { n: l.length - 4 }) : ''); },
    _mergeDraw() {
      const M = this._mrg, m = this._$.modal, plan = M.plan, busy = M.phase === 'busy', into = this._fnName(M.into);
      const pick = M.fns.map((f) => `<label class="fbrow mgmstay"><input type="radio" name="mgmstay" data-mstay="${esc(f.label)}" ${f.label === M.into ? 'checked' : ''} ${busy ? 'disabled' : ''}><span class="fbrm"><span class="fbrt">${esc(f.name)}</span><span class="fbrs">${esc(f.count)}</span></span></label>`).join('');
      const each = !plan ? '' : plan.from.map((x) => {
        const c = x.came, l = x.left, bits = (list) => list.filter(Boolean).join(', ');
        const come = bits([c.checks ? P('mgm_checks', c.checks) : '', c.rules ? P('mgm_rules', c.rules) : '', c.pins ? P('mgm_pins', c.pins) : '', c.dismissed ? P('mgm_dismissed', c.dismissed) : '', c.recipes ? P('mgm_recipes', c.recipes) : '']);
        const not = bits([l.frames ? P('mgm_frames', l.frames) : '', l.notes ? P('mgm_notes', l.notes) : '', l.presets ? P('mgm_presets', l.presets) : '', l.buttons ? P('mgm_buttons', l.buttons) : '']);
        const lost = (text, cls = '') => ` <span class="mgmlost${cls}">${esc(text)}</span>`;
        return `<li data-fn="${esc(x.label)}"><b>${esc(x.name)}</b>: ${esc(T('mgm_moves', { count: P('n_pieces', x.pieces), into: plan.into.name }))}${come ? ' ' + esc(T('mgm_with', { list: come })) : ''}`
          + (l.versions ? lost(P('mgm_vers_left', l.versions)) : '') + (not ? lost(T('mgm_left', { list: not })) : '') + (x.used.length ? lost(P('mgm_used', x.used.length, { list: this._mergeList(x.used), name: x.name, into: plan.into.name }), ' mgmused') : '') + '</li>';
      }).join('');
      const more = M.groups.length ? `<li data-groups="1">${esc(T('mgm_groups', { count: P('n_pieces', M.groups.reduce((n, x) => n + x.ids.length, 0)), names: M.groups.map((x) => x.name).join(', ') }))}</li>` : '';
      const why = (M.why ? [M.why] : []).concat(plan ? this._mergeBlocks(plan) : []);
      const what = M.phase === 'read' ? `<p class="muted" role="status">${T('mgm_reading')}</p>` : M.phase === 'err' ? '' : `<ul class="mgmlist">${each}${more}</ul>${plan && plan.unread.length ? `<p class="muted mgmunread">${esc(T('mgm_uses_unread', { list: this._mergeList(plan.unread) }))}</p>` : ''}<p class="hint mgmundo">${T('mgm_undo')}</p>${this._snapFreshNote()}`;
      m.innerHTML = dialog({ help: 'import#merging', cls: 'mgmdlg', icon: 'mdi:call-merge', title: esc(P('mgm_title', M.fns.length)), lead: T('mgm_lead'),
        // (what stands in the way first, under the choice that can end it: on a phone it was under the fold, and the button just off)
        body: `<h4 class="mgmh">${T('mgm_stay')}</h4><div class="mgmpick" role="radiogroup" aria-label="${esc(T('mgm_stay'))}">${pick}</div>`
          + (why.length ? `<div class="mgmwhy" role="alert">${why.map((w) => `<p class="dwarn">${esc(w)}</p>`).join('')}${M.phase === 'err' ? btn({ kind: 'text', act: 'merge-read', icon: 'mdi:refresh', text: T('try_again') }) : ''}</div>` : '')
          + (M.phase === 'err' ? '' : `<h4 class="mgmh">${T('mgm_what')}</h4>${what}`),
        foot: dialogFoot({ cancel: busy ? false : 'cancel', primary: { act: 'merge-go', text: busy ? T('mgm_going') : T('mgm_go', { name: into }), disabled: busy || !plan || !plan.can } }) });
      m.hidden = false;
      const f = m.querySelector('input[name="mgmstay"]:checked'); if (f && !busy) f.focus();
    },
    // done as it was reviewed. (0.39.0b9) The merge, its Undo and its Redo are the integration's; the pieces of new groups ticked with
    // them are labelled here, in the same undo step
    async _mergeGo() {
      const M = this._mrg, was = this._data.ui.current;
      if (!M || M.phase !== 'ok' || !M.plan.can) return;
      M.phase = 'busy'; M.why = '';
      this._mergeDraw();
      const into = M.into, intoName = this._fnName(into), from = M.plan.from.map((x) => x.label), names = M.plan.from.map((x) => x.name).join(', ');
      let r;
      try { r = await this._w.engine('functions_board/fn_merge', { into, from, sig: M.plan.sig, client: this._client() }); } catch (e) { await this._mergeRead(T('mgm_failed', { why: errText(e) })); return; }
      // (something of it changed since it was read: nothing was merged, and the plan as it is now is shown to be looked at again)
      if (r.replanned) { Object.assign(M, { phase: 'ok', plan: r.replanned, why: T('mgm_replanned') }); this._mergeDraw(); return; }
      const rec = this._rec(), op = r.op, back = (dir) => async (o) => { await this._w.engine('functions_board/fn_merge_back', { op, dir, force: !!(o && o.anyway) }); };
      rec.note({ check: (dir) => this._mergeCheck(op, dir), undo: back('undo'), redo: back('redo') });
      let n = r.pieces, part = '';
      try { for (const x of M.groups) for (const id of x.ids) { await this._label(id, into, true, M.cats, rec, { keep: M.keep }); n++; } } catch (e) { part = errText(e); }
      const refresh = async () => { this._store.changed('reg'); await this._sharedNow(); await this._ha.quiet(this._loadRegistries(), 'the registries after a merge, or its Undo: the registry events it set off read them again', null); this._renderList(); M.done(); };
      this._keep(rec, { label: into, text: T('mgm_step', { from: names, into: intoName }), onUndo: refresh, onRedo: refresh });
      if (from.includes(this._data.ui.current)) this._data.ui.current = into;
      if (this._mrg === M) { this._mrg = null; this._closeModal(); }
      await refresh();
      if (!this._page && (was === into || from.includes(was))) this._open(into, true);
      // (0.39.0b11) its saved checks, those that came with it and those it had, run on all of it now: the way there is to them
      const nc = this._checksOf(into).length;
      this._toast([T('mgm_done', { into: intoName, count: P('n_pieces', n) }), nc ? P('mgm_checks_now', nc) : '', part ? T('mgm_part', { e: part }) : ''].filter(Boolean).join(' '),
        [{ text: T('undo'), fn: this._undoLast() }, nc ? { text: T('mgm_see_checks'), fn: () => { this._go({ fn: into, panel: 'checks' }); } } : { text: T('go_there'), fn: () => { this._open(into); } }]);
    },
    async _mergeCheck(op, dir) {
      const r = await this._ws({ type: 'functions_board/fn_merge_check', op, dir }, { optional: 'gone after a restart: Undo itself says so', fallback: null });
      return !r || !r.changed.length;
    },
};
