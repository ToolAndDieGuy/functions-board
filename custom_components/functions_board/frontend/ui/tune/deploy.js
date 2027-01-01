// part: tune (ui/tune.js, which joins its files): what is edited and not deployed yet (0.39.2). A function's draft is one: the changes of every piece of
// it, made in Edit or in Template Studio, kept by the integration (lib/drafts.js) until somebody presses Deploy or discards them. Nothing of it runs at
// home. Whoever asks what is changed asks _draftOf: Edit's foot, Compare, the sandbox, the bar over the board, Versions.
import { applyChanges, btn, canon, errText, esc, P, presetMatch, T, tuneEdits } from '../../lib/index.js';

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
        if (had && had.base === t.base && had.draft === t.draft && had.named === t.named && canon(had.rekeys || []) === canon(rk || [])) { had.stale = t.stale; return; }
        S.drafts.set(t.key, { kind: t.kind, dom: t.dom, id: t.id == null ? undefined : String(t.id), entry: t.entry, name: t.name, label: (had && had.label) || c.label, bp: !!t.bp, meta: t.meta,
          fields: t.kind === 'entry' ? t.fields || (t.schema || []).map((f) => f.name) : undefined, base: t.base, draft: t.draft, rekeys: rk, named: t.named, spec: t.spec, stale: t.stale });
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
    _draftAdd(row) {
      const S = this._tuneState(), same = canon(row.base) === canon(row.draft) && !row.named, t = S.cur && S.cur.items.find((x) => x.key === row.key);
      if (t) Object.assign(t, { base: row.base, draft: row.draft, named: row.named, spec: row.spec, rekeys: row.rekeys, stale: false });
      if (same) S.drafts.delete(row.key); else S.drafts.set(row.key, row);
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
        if (d) Object.assign(t, { base: d.base, draft: d.draft, rekeys: d.rekeys, named: d.named, spec: d.spec }); else { t.draft = t.base; delete t.rekeys; delete t.named; delete t.spec; }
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
          if (is !== canon(d.base) && is === canon(d.draft) && !d.named) S.drafts.delete(d.key); else d.stale = is !== canon(d.base);
        });
        this._draftBar();
      });
    },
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
      const list = [...keys].sort().join();
      if (list !== this._tune.marked) { this._tune.marked = list; this._olDraw(); }
      this._els.forEach((b, k) => {
        const had = b.querySelector(':scope>.dfttag');
        if (keys.has(k) === !!had) return;
        moved = true;
        if (had) had.remove(); else b.insertAdjacentHTML('afterbegin', this._draftTag());
      });
      if (moved) this._refreshStates();
    },
    _draftTag() { return `<span class="vdtag dfttag" title="${T('dft_tag_t')}">${T('dft_tag')}</span> `; },
    // all of it, held against what runs now (Compare). Changed somewhere else since: the piece that was
    async _draftSee() {
      const label = this._data.ui.current, items = this._draftOf(label), stale = items.find((t) => t.stale);
      if (!items.length) return;
      if (stale) { await this._tuneReopen(stale.key); return; }
      await this._openFnTune();
      if (this._dw.is('tune')) this._cmpOpen();
    },
    // ---- Deploy: every changed piece of the function, each only over what it was made on (changed elsewhere since, it says so instead), as one undo step
    async _tuneSave() {
      const S = this._tuneState(), c = S.cur && this._dw.is('tune') ? S.cur : null, label = c ? c.label : this._data.ui.current;
      if (S.going || !label) return;
      const items = this._draftOf(label);
      if (!items.length || items.some((t) => t.stale)) return;
      // (0.36.11) through the one way to change things (lib/change.js), which is what this save always did: any place
      // moved, nothing written; a write that fails stops the rest, and what was written is one undo step
      const rec = this._rec();
      const noId = (x) => { const d = Object.assign({}, x); delete d.id; return d; };
      // (0.37.1, a review: R11) with each config the pins that follow it as they are now: an edit made while the save is
      // on its way (and its pins) is the draft's still, written with the next save
      const writes = items.map((t) => Object.assign({ d: t.draft, rk: (t.rekeys || []).slice(), named: t.named, spec: t.spec }, t.kind === 'entry' ? { entry: t.entry, on: t.base, to: t.draft, name: t.name, t } : t.kind === 'helper' ? { helper: t.dom, id: t.id, on: t.base, to: noId(t.draft), name: t.name, t } : { dom: t.dom, id: t.id, on: t.base, to: t.draft, name: t.name, t }));
      let err = null, failed = null, kept = false, done = [];
      S.going = true;
      this._draftBar();
      try {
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
      } catch (e) { err = e; } finally { S.going = false; }
      // a preset applied and still matching what's saved: the step is named for it
      const pre = done.length && c && c.mode === 'fn' && S.preset && (this._tunePanel(c.label).presets || []).find((p) => p.id === S.preset);
      const named = pre && presetMatch(pre, this._tuneValueOf(this._tuneFnEntries(c)));
      // (0.37.1, N29) a step whenever the recorder holds a write: one whose answer never came is in it (it may have
      // been made) though nothing here is known to be saved. It was dropped while only `done` was looked at
      kept = this._keep(rec, { label, text: named ? T('tune_step_preset', { name: pre.name, fnName: this._fnName(label) }) : done.length === 1 ? T('tune_step', { name: done[0].name }) : done.length ? T('tune_step_fn', { n: done.length, fnName: this._fnName(label) }) : T('tune_step', { name: failed ? failed.name : this._fnName(label) }) });
      // (0.37.1, a second review: H3) (0.37.0rc3) what was written, not the draft as it is by now: a change made while it was on its way stays, on what
      // was written, for the next Deploy
      done.forEach((w) => {
        const k = w.t.key, in_ = S.cur ? S.cur.items.find((x) => x.key === k) : null, row = S.drafts.get(k);
        new Set([w.t, in_, row].filter(Boolean)).forEach((x) => {
          if (w.rk.length && canon((x.rekeys || []).slice(0, w.rk.length)) === canon(w.rk)) { const rest = x.rekeys.slice(w.rk.length); if (rest.length) x.rekeys = rest; else delete x.rekeys; }
          if (canon(x.base) !== canon(w.on)) return; x.base = w.d; if (x.named === w.named) delete x.named; if (x.spec === w.spec) delete x.spec;
        });
        const now = in_ || row;
        if (row && (!now || !this._tuneDirty(now))) S.drafts.delete(k); else if (row) S.drafts.set(k, Object.assign({}, row, { base: now.base, draft: now.draft, rekeys: now.rekeys }));
      });
      S.review = false;
      S.preset = null;
      if (S.cur && S.cur === c && this._dw.is('tune')) { this._cmpEnd(); this._tuneDraw(); }
      this._draftBar();
      if (err) this._toast(T('tune_save_err', { name: failed ? failed.name : '', e: errText(err) }), kept ? [{ text: T('undo'), fn: this._undoLast() }] : undefined);
      else this._toast(done.length === 1 ? T('tune_saved', { name: done[0].name }) : T('tune_saved_fn', { n: done.length }), [{ text: T('undo'), fn: this._undoLast() }]);
      if (done.some((w) => w.named)) this._store.changed('reg');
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
        delete t.rekeys; delete t.named; delete t.spec;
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
    // changed or not: its values, or (Template Studio) the name it is to have
    _tuneDirty(t) { return !!t && !!t.base && !t.ro && (!!t.named || tuneEdits(t.base, t.draft).length > 0); },
};
