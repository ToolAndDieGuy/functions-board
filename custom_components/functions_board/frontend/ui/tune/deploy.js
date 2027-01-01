// part: tune (ui/tune.js, which joins its files): what is edited and not deployed yet (0.39.2). A function's draft is one: the changes of every piece of
// it, made in Edit or in Template Studio, kept by the integration (lib/drafts.js) until somebody presses Deploy or discards them. Nothing of it runs at
// home. Whoever asks what is changed asks _draftOf: Edit's foot, Compare, the sandbox, the bar over the board, Versions.
import { applyChanges, btn, canon, dialog, dialogFoot, errText, esc, lead, P, presetMatch, row, T, tuneEdits } from '../../lib/index.js';

export const tunePartDeploy = {
    // ---- the draft
    // what is open in Edit put with the rest, as it is in hand now
    _draftSync() {
      const S = this._tune, c = S && S.cur;
      if (!c || this._ver) return;
      let moved = false;
      c.items.forEach((t) => {
        if (!t.base || t.ro) return;
        const had = S.drafts.get(t.key);
        if (!this._tuneDirty(t)) { if (had) { S.drafts.delete(t.key); moved = true; } return; }
        const rk = t.rekeys && t.rekeys.length ? t.rekeys.slice() : undefined;
        if (had && had.base === t.base && had.draft === t.draft && had.named === t.named && !!had.gone === !!t.gone && canon(had.rekeys || []) === canon(rk || [])) { had.stale = t.stale; return; }
        S.drafts.set(t.key, { kind: t.kind, dom: t.dom, id: t.id == null ? undefined : String(t.id), entry: t.entry, name: t.name, label: (had && had.label) || c.label, bp: !!t.bp, meta: t.meta,
          fields: t.kind === 'entry' ? t.fields || (t.schema || []).map((f) => f.name) : undefined, base: t.base, draft: t.draft, rekeys: rk, named: t.named, spec: t.spec, gone: t.gone || undefined, stale: t.stale });
        moved = true;
      });
      if (moved) this._draftBar();
    },
    // every piece of this function that has changes: those open in Edit as they are there, the others as they are kept
    _draftOf(label) {
      const S = this._tune;
      if (!S || !label || this._ver) return [];
      this._draftSync();
      const c = S.cur && S.cur.label === label ? S.cur : null, open = c ? c.items.filter((t) => t.base && !t.ro) : [], mine = new Set(open.map((t) => t.key));
      return open.filter((t) => this._tuneDirty(t)).concat([...S.drafts.values()].filter((d) => !mine.has(d.key) && this._draftIn(d, label)));
    },
    // (a piece another function has too is changed in both; one gone from Home Assistant is nobody's)
    _draftIn(d, label) { return !!(this._entMap.get(d.key) || this._hass.states[d.key]) && (d.label === label || this._fnsOfKey(d.key).includes(label)); },
    // the function an edit made somewhere else than on its board is deployed with; null: none has this piece
    _draftHome(key, label) { const l = this._fnsOfKey(key); return [label, ...l].find((x) => x && this._data.functions.includes(x) && (l.includes(x) || (this._model && this._model.label === x && this._model.nodes.has(key)))) || null; },
    _draftHas(label) { const S = this._tune; return !!S && [...S.drafts.values()].some((d) => this._draftIn(d, label)); },
    _draftRow(key) { const S = this._tune; this._draftSync(); return (S && S.drafts.get(key)) || null; },
    // something edited there, put with the rest (Template Studio): false where it changes nothing
    _draftAdd(d) {
      const S = this._tuneState(), same = canon(d.base) === canon(d.draft) && !d.named && !d.gone, t = S.cur && S.cur.items.find((x) => x.key === d.key);
      if (t) Object.assign(t, { base: d.base, draft: d.draft, named: d.named, spec: d.spec, rekeys: d.rekeys, gone: d.gone, stale: false });
      if (same) S.drafts.delete(d.key); else S.drafts.set(d.key, d);
      this._draftBar();
      return !same;
    },
    // read as the board starts, and again when another device says it has others
    _draftRead() { return this._storeMode === 'shared' ? this._ha.quiet(this._tuneState().drafts.read().then(() => this._draftBar()), 'an integration from before 0.39.2 (updated, not restarted) keeps no edits', null) : null; },
    // another device changed these: what is open here is as it left them
    _draftMoved(keys) {
      const S = this._tuneState(), c = S.cur;
      let shown = false;
      (c ? c.items : []).forEach((t) => {
        if (!keys.includes(t.key) || !t.base || t.ro) return;
        const d = S.drafts.get(t.key);
        shown = true;
        if (d) Object.assign(t, { base: d.base, draft: d.draft, rekeys: d.rekeys, named: d.named, spec: d.spec, gone: d.gone }); else { t.draft = t.base; delete t.rekeys; delete t.named; delete t.spec; delete t.gone; }
      });
      if (shown && this._dw.is('tune')) this._tuneDraw();
      this._draftBar();
      this._draftCheck();
    },
    // whether what is there is still what each was made on: changed since, it can't be deployed over that. One that is there just as edited is done
    _draftCheck() {
      const S = this._tune, label = this._data && this._data.ui.current;
      if (!S || !S.drafts.size || !label || this._ver) return;
      this._clock.after('drafts-ck', 500, async () => {
        const open = new Set(S.cur ? S.cur.items.map((t) => t.key) : []), rows = [...S.drafts.values()].filter((d) => !open.has(d.key) && this._draftIn(d, label));
        const now = await Promise.all(rows.map((d) => this._ha.soft(this._tuneRead(d), 'an edit that isn\'t deployed, held against what is there', undefined)));
        rows.forEach((d, i) => {
          if (S.drafts.get(d.key) !== d || now[i] === undefined || S.going) return;
          const is = now[i] ? canon(now[i]) : null;
          if (d.gone) { d.stale = now[i] ? is !== canon(d.base) : false; return; }
          if (is !== canon(d.base) && is === canon(d.draft) && !d.named) S.drafts.delete(d.key); else d.stale = is !== canon(d.base);
        });
        this._draftBar();
      });
    },
    // ---- (0.39.2) a piece to be deleted: an edit like any other, which waits for Deploy. What was edited of it stays with it, for when it is kept after all
    _draftGone(key) { const d = this._draftRow(key); return !!(d && d.gone); },
    // the entities that go with it: a helper set up through a form goes with all that its entry made
    _draftGoes(t) { return t.kind === 'entry' ? [...new Set([t.key].concat(this._ents.filter((e) => e.config_entry_id === t.entry).map((e) => e.entity_id)))] : [t.key]; },
    // p: how it can be deleted (ui/removal.js: _howDelete)
    async _draftDelete(p, label) {
      // (changed since the dialog read it: nobody has agreed to that one going)
      const is = await this._delNow(p);
      if (!is.now || !is.same) { this._toast(T('could_not_delete', { failed: `${p.name}: ${is.why}${is.now ? ' ' + T('del_review_again') : ''}` })); return; }
      const at = p.how === 'config' ? { kind: 'logic', dom: p.dom, id: String(p.cid) } : p.how === 'collection' ? { kind: 'helper', dom: p.dom, id: String(p.item.id) } : { kind: 'entry', dom: p.reg.platform, id: p.entryId, entry: p.entryId };
      const base = (await this._tuneRead(at)) || (p.how === 'entry' ? {} : null), had = this._draftRow(p.id), on = had && canon(had.base) === canon(base) ? had : null;
      if (!base) throw new Error(T('del_gone'));
      this._draftAdd(Object.assign({}, on || { draft: base }, at, { key: p.id, name: p.name, label, base, gone: true, stale: false }));
      this._draftShow();
      this._toast(T('dft_del', { name: p.name }), [{ text: T('undo'), fn: () => this._draftKeep(p.id) }]);
    },
    _draftDrop(key) { const d = this._draftRow(key); if (d) this._draftAdd(Object.assign({}, d, { draft: d.base, named: undefined, gone: undefined })); },
    _draftKeep(key) {
      const d = this._draftRow(key);
      if (!d || !d.gone || this._tune.going) return;
      this._draftAdd(Object.assign({}, d, { gone: undefined }));
      this._draftShow();
    },
    _draftShow() { if (this._dw.is('tune') && this._tune.cur) this._tuneDraw(); },
    // in Edit: it, and the way to keep it
    _draftGoneHtml(list) { return list.map((t) => row({ key: 'del|' + t.key, icon: 'mdi:delete-clock-outline', title: esc(t.name), sub: this._tuneChanges(t).map(esc).join(' '), actions: [btn({ kind: 'text', act: 'dft-keep', icon: 'mdi:restore', data: { k: t.key }, text: T('dft_keep') })] })).join(''); },
    // the main button of Edit and of Compare: one part's edit is saved with the function's others, and only the function is deployed
    _tuneDone(one, off) {
      const o = { kind: 'primary', disabled: off, describedby: off ? 'tunewhy' : undefined };
      return btn(one ? Object.assign(o, { act: 'tune-keep', text: T('tw_keep') }) : Object.assign(o, { act: 'tune-save', text: T('tune_save') }));
    },
    // one piece is done with: what was changed of it is with the function's others already (_draftSync), and the board, with Deploy over it, is what is next
    _tuneKept() {
      const c = this._tune.cur;
      if (!c) return;
      this._draftSync();
      this._closeDrawer();
      this._toast(T('tw_kept', { name: this._fnName(c.label) }));
    },
    // what the bar is about, for who tries it (ui/compare.js)
    _draftNow(label) { const dirty = this._draftOf(label); return { key: '@bar', label, dirty, stale: dirty.some((t) => t.stale) }; },
    // ---- the bar over the board: how much isn't deployed, and what to do with it (not while Edit is open, whose foot says it)
    _draftBar() {
      const el = this._$ && this._$.dftbar, label = this._data && this._data.ui.current;
      if (!el) return;
      const on = !!label && !!this._model && this._model.label === label && !this._page && !this._ver, items = on ? this._draftOf(label) : [];
      const n = items.reduce((m, t) => m + Math.max(1, this._tuneChanges(t).length), 0), stale = items.find((t) => t.stale), going = !!this._tune.going;
      el.hidden = !n;
      this._put(el, !n ? '' : `<ha-icon icon="${stale ? 'mdi:alert-outline' : 'mdi:rocket-launch-outline'}" aria-hidden="true"></ha-icon><span class="dfw" role="status"><b>${P('dft_n', n)}</b>${stale ? ` ${esc(T('dft_stale', { name: stale.name }))}` : ''}</span><span class="dfb">`
        + btn({ kind: 'text', act: 'dft-discard', text: T('dft_discard'), disabled: going }) + btn({ kind: 'secondary', act: 'dft-see', icon: 'mdi:compare-horizontal', text: stale ? T('dft_look') : T('cmp_pre_see') })
        + btn({ kind: 'primary', act: 'tune-save', text: T('tune_save'), title: T('dft_deploy_t'), disabled: going || !!stale }) + '</span>');
      // ... and the boxes it is about
      const keys = new Set(items.map((t) => t.key));
      let moved = false;
      // (and the functions, in their list)
      const fns = this._data.functions.filter((l) => this._draftHas(l)).join();
      if (fns !== this._tune.fns) { this._tune.fns = fns; this._renderList(); }
      const gone = new Set(items.filter((t) => t.gone).map((t) => t.key)), list = [...keys].sort().map((k) => k + (gone.has(k) ? '-' : '')).join();
      // (0.39.2) tried on the saved checks by itself, as in Edit's foot: Deploy says so where one would newly break
      if (!this._dw.is('tune')) this._cmpPreBar(label, n);
      if (list !== this._tune.marked) { this._tune.marked = list; this._olDraw(); }
      this._els.forEach((b, k) => {
        const had = b.querySelector(':scope>.dfttag');
        if (keys.has(k) === !!had && (!had || had.hasAttribute('data-gone') === gone.has(k))) return;
        moved = true;
        if (had) had.remove();
        if (keys.has(k)) b.insertAdjacentHTML('afterbegin', this._draftTag(k));
      });
      if (moved) this._refreshStates();
    },
    _draftTag(key) { return this._draftGone(key) ? `<span class="vdtag dfttag" data-gone title="${T('dft_tag_gone_t')}">${T('dft_tag_gone')}</span> ` : `<span class="vdtag dfttag" title="${T('dft_tag_t')}">${T('dft_tag')}</span> `; },
    // all of it, held against what runs now (Compare). Changed somewhere else since: the piece that was
    // from: Template Studio's, which asked for it: what is there to do next is its own (ui/wizard.js: _twAgain)
    async _draftSee(from) {
      const label = this._data.ui.current, items = this._draftOf(label), stale = items.find((t) => t.stale);
      if (!items.length) return;
      if (stale) { await this._tuneReopen(stale.key); return; }
      await this._openFnTune();
      if (this._dw.is('tune')) this._cmpOpen(from);
    },
    // ---- Deploy: every changed piece of the function, each only over what it was made on (changed elsewhere since, it says so instead), as one undo step
    // (0.39.2) it asks first only where there is something to know: a check that was tried and would newly break, or a part that nothing can bring back
    _tuneSaveAsk(label, items) {
      const breaks = this._cmpBreaks(label), hard = items.filter((t) => t.gone && t.kind === 'entry').map((t) => t.name);
      if (!breaks.length && !hard.length) return false;
      const m = this._$.modal, li = (l) => `<ul class="dlist2">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'edit#deploy', icon: 'mdi:alert-outline', title: T('dft_ask_h'),
        body: (breaks.length ? `<p class="dtext">${P('dft_ask_breaks', breaks.length)}</p>${li(breaks)}` : '') + (hard.length ? `<p class="dtext dno">${T('dft_ask_hard')}</p>${li(hard)}` : ''),
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'dft-ask-see', icon: 'mdi:compare-horizontal', text: T('cmp_pre_see') })], primary: { act: 'dft-go', text: T('dft_ask_go'), kind: 'danger' } }) });
      return true;
    },
    async _tuneSave(asked) {
      const S = this._tuneState(), c = S.cur && this._dw.is('tune') ? S.cur : null, label = c ? c.label : this._data.ui.current;
      if (S.going || !label) return;
      const all = this._draftOf(label), items = all.filter((t) => !t.gone), gone = all.filter((t) => t.gone);
      if (!all.length || all.some((t) => t.stale)) return;
      if (!asked && this._tuneSaveAsk(label, all)) return;
      // (0.36.11) through the one way to change things (lib/change.js), which is what this save always did: any place
      // moved, nothing written; a write that fails stops the rest, and what was written is one undo step
      const rec = this._rec();
      const noId = (x) => { const d = Object.assign({}, x); delete d.id; return d; };
      // (0.37.1, a review: R11) with each config the pins that follow it as they are now: an edit made while the save is
      // on its way (and its pins) is the draft's still, written with the next save
      const writes = items.map((t) => Object.assign({ d: t.draft, rk: (t.rekeys || []).slice(), named: t.named, spec: t.spec }, t.kind === 'entry' ? { entry: t.entry, on: t.base, to: t.draft, name: t.name, t } : t.kind === 'helper' ? { helper: t.dom, id: t.id, on: t.base, to: noId(t.draft), name: t.name, t } : { dom: t.dom, id: t.id, on: t.base, to: t.draft, name: t.name, t }));
      let err = null, failed = null, kept = false, done = [], dels = null;
      S.going = true;
      this._draftBar();
      try {
        // (what is to be deleted was changed somewhere else since: nothing is done, as with any other edit)
        const is = await Promise.all(gone.map((t) => this._tuneRead(t))), moved = gone.filter((t, i) => is[i] && canon(is[i]) !== canon(t.base));
        if (moved.length) { moved.forEach((t) => { t.stale = true; }); if (S.cur === c && c) { this._cmpEnd(); this._tuneDraw(); } return; }
        const r = await applyChanges(rec, writes.filter((w) => canon(w.on) !== canon(w.d)));
        r.stale.forEach((w) => { w.t.stale = true; });
        if (r.stale.length && !r.done.length) { if (S.cur === c && c) { this._cmpEnd(); this._tuneDraw(); } return; }
        done = r.done.concat(r.failed ? [] : writes.filter((w) => canon(w.on) === canon(w.d)));
        for (const w of done) {
          const t = w.t, k = t.key, keys = w.rk;
          // (0.37.3, N39) the pins that follow a changed step, written now with it, in every function pinning it
          if (keys.length && this._tuneRekey(k, keys).length) rec.note({ undo: async () => { this._tuneRekey(k, keys, { back: true }); }, redo: async () => { this._tuneRekey(k, keys); } });
          // (0.39.2) what Template Studio keeps of a helper besides: the blocks it was made of, and the name it was given
          if (w.spec !== undefined) this._draftSpec(rec, t.label || label, k, w.spec);
          if (w.named) await rec.registry('entity', 'update', { entity_id: k, name: w.named });
        }
        if (r.failed && !r.stale.length) { err = r.error; failed = r.failed.t; }
        // (last: what was edited may be what stops using them)
        if (gone.length && !r.failed && !r.stale.length) {
          // (one that isn't there any more: somebody else did it)
          const plans = await Promise.all(gone.map((t) => this._howDelete(t.key, true)));
          plans.filter((p) => p.gone).forEach((p) => S.drafts.delete(p.id));
          dels = await this._delInto(rec, plans, { cause: 'item', label });
          dels.failed.push(...plans.filter((p) => !p.can && !p.gone).map((p) => `${p.name}: ${p.why}`));
        }
      } catch (e) { err = e; } finally { S.going = false; }
      // a preset applied and still matching what's saved: the step is named for it
      const pre = done.length && c && c.mode === 'fn' && S.preset && (this._tunePanel(c.label).presets || []).find((p) => p.id === S.preset);
      const named = pre && presetMatch(pre, this._tuneValueOf(this._tuneFnEntries(c)));
      // (0.37.1, N29) a step whenever the recorder holds a write: one whose answer never came is in it (it may have
      // been made) though nothing here is known to be saved. It was dropped while only `done` was looked at
      const went = dels ? dels.done : [], n = done.length + went.length;
      kept = this._keep(rec, { label, text: went.length && n === 1 ? T('delete', { name: went[0].name }) : went.length ? T('tune_step_fn', { n, fnName: this._fnName(label) }) : named ? T('tune_step_preset', { name: pre.name, fnName: this._fnName(label) }) : done.length === 1 ? T('tune_step', { name: done[0].name }) : done.length ? T('tune_step_fn', { n: done.length, fnName: this._fnName(label) }) : T('tune_step', { name: failed ? failed.name : this._fnName(label) }) });
      // (0.37.1, a second review: H3) (0.37.0rc3) what was written, not the draft as it is by now: a change made while it was on its way stays, on what
      // was written, for the next Deploy
      done.forEach((w) => {
        const k = w.t.key, in_ = S.cur ? S.cur.items.find((x) => x.key === k) : null, had = S.drafts.get(k);
        new Set([w.t, in_, had].filter(Boolean)).forEach((x) => {
          if (w.rk.length && canon((x.rekeys || []).slice(0, w.rk.length)) === canon(w.rk)) { const rest = x.rekeys.slice(w.rk.length); if (rest.length) x.rekeys = rest; else delete x.rekeys; }
          if (canon(x.base) !== canon(w.on)) return; x.base = w.d; if (x.named === w.named) delete x.named; if (x.spec === w.spec) delete x.spec;
        });
        const now = in_ || had;
        if (had && (!now || !this._tuneDirty(now))) S.drafts.delete(k); else if (had) S.drafts.set(k, Object.assign({}, had, { base: now.base, draft: now.draft, rekeys: now.rekeys }));
      });
      if (dels) dels.step.kept = kept;
      const goneKeys = new Set(went.map((p) => p.id));
      goneKeys.forEach((k) => S.drafts.delete(k));
      if (S.cur && goneKeys.size) S.cur.items = S.cur.items.filter((t) => !goneKeys.has(t.key));
      S.review = false;
      S.preset = null;
      if (this._sel && goneKeys.has(this._sel)) this._select(null);
      if (S.cur && S.cur === c && this._dw.is('tune')) { this._cmpEnd(); if (c.items.length || c.mode === 'fn') this._tuneDraw(); else this._closeDrawer(); }
      this._draftBar();
      const back = done.length || went.some((p) => p.undo) ? [{ text: T('undo'), fn: this._undoLast() }] : undefined;
      if (!err && dels && dels.failed.length) this._toast(T('could_not_delete', { failed: dels.failed.join('; ') }), kept ? back : undefined);
      else if (!err && went.length) this._toast(n === 1 ? T('deleted_2', { name: went[0].name }) : T('tune_saved_fn', { n }), back);
      else if (err) this._toast(T('tune_save_err', { name: failed ? failed.name : '', e: errText(err) }), kept ? [{ text: T('undo'), fn: this._undoLast() }] : undefined);
      else this._toast(done.length === 1 ? T('tune_saved', { name: done[0].name }) : T('tune_saved_fn', { n: done.length }), [{ text: T('undo'), fn: this._undoLast() }]);
      if (went.length) this._store.changed('cfg:');
      if (went.length || done.some((w) => w.named)) this._store.changed('reg');
      this._configChanged();
    },
    _draftSpec(rec, label, key, spec) {
      const put = (x) => { const L = this._layout(label); L.builders = Object.assign({}, L.builders || {}); if (x) L.builders[key] = x; else delete L.builders[key]; this._save(); }, was = (this._layout(label).builders || {})[key] || null, now = spec || was;
      if (canon(was) === canon(now)) return;
      put(now);
      rec.note({ undo: async () => { put(was); }, redo: async () => { put(now); } });
    },
    // ---- let go of: this piece's changes (Edit on one), or all of the function's. For a moment there is a way back
    _tuneDiscard(all) {
      const S = this._tuneState(), c = S.cur && this._dw.is('tune') ? S.cur : null, label = c ? c.label : this._data.ui.current;
      if (S.going || !label) return;
      const items = (c && c.mode === 'one' && !all ? c.items : this._draftOf(label)).filter((t) => t.base && (this._tuneDirty(t) || t.stale)), at = c && (c.mode === 'fn' ? '@fn' : c.items[0].key);
      if (!items.length) return;
      this._draftSync();
      const rows = items.map((t) => S.drafts.get(t.key)).filter(Boolean).map((d) => Object.assign({}, d)), stale = !!c && c.items.some((t) => t.stale);
      items.forEach((t) => {
        S.drafts.delete(t.key);
        // pins that followed a step into what it was changed to are back with what it is (they were never written)
        delete t.rekeys; delete t.named; delete t.spec; delete t.gone;
        t.draft = t.base;
        this._tuneOpen(t.key).clear();
      });
      const again = (key) => { S.cur = null; this._tuneReopen(key); };
      // stale: read what's stored now (let go first, so leaving doesn't keep the changes again)
      if (stale) again(at);
      else if (c) { S.review = false; S.preset = null; this._cmpEnd(); this._tuneDraw(); }
      this._draftBar();
      if (rows.length) this._toast(rows.length === 1 ? T('dft_gone', { name: rows[0].name }) : T('dft_gone_n', { n: rows.length }), [{ text: T('undo'), fn: () => {
        const open = this._dw.is('tune') && S.cur ? (S.cur.mode === 'fn' ? '@fn' : S.cur.items[0].key) : null;
        if (open) S.cur = null;
        rows.forEach((d) => { if (!S.drafts.has(d.key)) S.drafts.set(d.key, d); });
        this._draftBar();
        if (open) this._tuneReopen(open);
      } }]);
    },
    // changed or not: its values, (Template Studio) the name it is to have, or that it is to be deleted
    _tuneDirty(t) { return !!t && !!t.base && !t.ro && (!!t.gone || !!t.named || tuneEdits(t.base, t.draft).length > 0); },
};
