import { attrStr, cmpRecordPut, sbxHeardFrom, analyze, attrName, attrOnly, btn, canon, cap, dayText, evid, fold, reachOf, result, cmpActive, cmpBars, cmpBreak, cmpDiffers, cmpDimWords, cmpFirst, cmpSame, cmpLane, cmpMoved, cmpStart1, cmpValued, cmpOwnOut, cmpPut, cmpStart, cmpSun, cmpTicks, cmpSpells, cmpTimeIn, cmpUnknown, cmpWindow, cmpWorst, CMP_ORDER, isRule, madeAgain, looked, ruleEnts, ruleSubjects, errText, esc, fmtDiffDur, helpBtn, histT, P, sbxHears, sbxHistory, sbxPast, seg, sign, SIGNS, T, tag, timeText, tzParts, unhtml, working } from '../lib/index.js';

// an outcome in words, and its look
const OUT = {
  broken: [() => T('cmp_o_broken'), 'red', 'mdi:close-circle'], cant: [() => T('cmp_o_cant'), 'amber', 'mdi:help-circle-outline'], already: [() => T('cmp_o_already'), 'neutral', 'mdi:alert-circle-outline'],
  fixed: [() => T('cmp_o_fixed'), 'green', 'mdi:check-circle'], same: [() => T('cmp_o_same'), 'green', 'mdi:check-circle'],
  idle: [() => T('cmp_o_idle'), 'neutral', 'mdi:minus-circle-outline'],
};
// ... and as what came of something (lib/kit.js)
const HOW = { broken: 'bad', cant: 'unsure', already: 'was', fixed: 'ok', same: 'ok', idle: 'idle' };
const DAYS = [1, 3, 7];
// how many entities' bars are shown
const SHOWN = 4;
// ... and how many of the recorded changes taken for the automations' own
const TOOK = 40;
const all0 = (H) => H.inputs.concat(H.outputs);

// (0.39.2) an edit as it is run, of what Edit gives of it (_tuneExtras): { ids: all it changes, of: Map of the configs, attrs: the settings of simple
// helpers, was, made: the helpers Home Assistant works out from their settings, as saved and as edited, gone: what it deletes, items: these pieces with the edited ones in place,
// also: what the checks have to read besides }
const cmpEdit = (extras) => {
  const of = new Map(extras.filter((x) => x.cfg).map((x) => [x.id, x.cfg])), by = (l, k) => Object.fromEntries(l.map((x) => [x.id, x[k]])), helpers = extras.filter((x) => x.derived);
  const made = by(helpers, 'derived'), was = by(helpers, 'was'), gone = extras.filter((x) => x.gone).map((x) => x.id);
  return { ids: extras.map((x) => x.id), of, attrs: by(extras.filter((x) => x.attrs), 'attrs'), made, was, gone, items: (l) => l.filter((x) => !gone.includes(x.id)).map((x) => (of.has(x.id) ? { id: x.id, cfg: of.get(x.id) } : x)),
    also: [...of].map(([id, cfg]) => ({ id, cfg })).concat(helpers.map((x) => ({ id: x.id, reads: [x.id, ...x.derived.reads, ...x.was.reads] }))) };
};

export const comparePart = {
    /* ======================================================================================================
       part: compare: an unsaved edit compared with what is saved, before it is saved. A view of Edit (the drawer stays in the
       mode tune, the draft where it is): Compare in Edit's foot opens it, ← goes back. It runs the function's saved checks,
       or a period of recorded history, on both versions (lib/sandbox/compare.js, through the one check runner) and says what
       came of it: newly broken, already broken, fixed, still passes, can't tell; what is done differently first, by whom; and
       what each entity did, side by side. The values changed are there with their controls: changed again, it is worked out
       again. It writes nothing. Owns _cmp (PARTS):
       { key: what of Edit it is about ('@fn' or a piece), src: checks | history, days, seq: the run in hand (an older one's
       answer is dropped), sig: what the answer is of (the edit, and _checksMark: the function's checks, rules, pieces and the
       configs), phase: run | done | clean (nothing is changed) | none (nothing to try it on) | err, n, i: how far it is, ones: the
       answers, a scenario each (cmpPut), sel: the one shown, whole: all of its time, not only around the change, seen: the values
       shown, away: the sandbox is open on it (its ← comes back), base: the saved version's runs, kept while the configs and the
       pieces stay as they are, work: the edit as it is run (_cmpWork), far: the other functions it reaches (_cmpFar) }
       Whoever changes any of that, here or on another board, calls _cmpChanged (ui/saved.js: _boardMoved, a reload): what is
       an answer to something else goes at once, and is worked out again. What has nothing to do with it starts nothing.
       ====================================================================================================== */
    plug() {
      return {
        actions: {
          'cmp-open': () => { this._cmpOpen(); },
          'cmp-back': () => { this._cmpClose(); },
          'cmp-src': (el) => { this._cmpSet({ src: el.dataset.v }); },
          'cmp-days': (el) => { this._cmpSet({ days: +el.dataset.v }); },
          'cmp-sel': (el) => { const c = this._cmp; if (c) { c.sel = el.dataset.id; c.whole = false; this._cmpDraw(); const h = this._$.drawer.querySelector('.cmpwhat'); if (h) { h.scrollIntoView({ block: 'nearest' }); h.focus({ preventScroll: true }); } } },
          'cmp-zoom': (el) => { if (this._cmp) { this._cmp.whole = el.dataset.v === 'all'; this._cmpDraw(); } },
          'cmp-show': (el) => this._cmpShow(el.dataset.v || 'edited', el.dataset.at || 'first'),
          'cmp-unsay': () => { const s = this._cmp && this._cmp.said; return s && s.undo(); },
          'cmp-far': () => this._cmpFarGo(),
          // (0.39.0b11) each thing the answer says leads to what it goes by
          'cmp-to': (el) => { const s = this._$.drawer.querySelector(`.cmpans > [data-key="${el.dataset.id}"]`), h = s && s.querySelector('h4'); if (!s) return; s.scrollIntoView({ block: 'start' }); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } },
        },
        // (come back to from its sandbox. One that is over: Edit, which has the draft)
        places: { compare: { mode: 'tune', open: (at) => { const c = this._cmp; if (c && c.key === at.key && c.away) { c.away = false; c.refocus = true; } else this._cmpEnd(); return this._tuneReopen(at.key); } } },
      };
    },
    // it is what Edit shows now
    _cmpOn() { const c = this._cmp, n = c && !c.away && this._tuneNow(); return !!n && n.key === c.key; },
    // from: Template Studio's; bar: the bar over the board's, which is what it goes back to, and where the function is deployed
    _cmpOpen(from, bar) {
      const n = this._tuneNow();
      if (!n || !n.dirty.length || n.stale) return;
      const has = this._checksOf(n.label).length > 0;
      this._cmp = { key: n.key, label: n.label, src: has || !this._cmpHist() ? 'checks' : 'history', days: 1, seq: 0, sig: '', phase: 'run', n: 0, i: 0, ones: [], sel: null, whole: false, seen: new Set(), away: false, base: new Map(), baseSig: '', from, bar };
      this._cmpDraw(true);
      this._cmpFocus('.dhead [data-act="cmp-back"]');
    },
    // back to Edit, as it was: the draft was never anywhere else
    _cmpClose() { const { from, bar } = this._cmp || {}; this._cmpEnd(); if (from) { this._twAgain(from); return; } if (bar) { this._closeDrawer(); return; } this._tuneDraw(); this._cmpFocus('.tfoot [data-act="cmp-open"]'); },
    _cmpEnd() { if (this._cmp) this._cmp.seq++; this._cmp = null; },
    // Edit gave way to something else: its own sandbox (the comparison waits for its ←), or anything (it is over)
    // (what was tried for Edit's foot is of the function's changes, so it stands for the bar over the board as well, which asks where one newly breaks)
    _cmpLeft(own) { const c = this._cmp; if (!own && this._cmpPre) this._cmpPre.key = '@bar'; if (!c) return; if (own && c.away) return; this._cmpEnd(); },
    _cmpFocus(sel) { const el = this._$.drawer.querySelector(sel); if (el) el.focus(); },
    _cmpHist() { return ((this._hass.config && this._hass.config.components) || []).includes('history'); },
    _cmpSet(o) { const c = this._cmp; if (!c) return; Object.assign(c, o, { sel: null, whole: false }); this._cmpChanged(); },
    // what an answer is about: another draft, check, rule, piece, config or scenario is another question
    _cmpSig() { const c = this._cmp, n = this._tuneNow(); return n ? canon([n.dirty.map((t) => [t.key, t.draft, t.base, !!t.gone]), c.src, c.src === 'history' ? c.days : 0, this._checksMark(c.label)]) : ''; },
    // something was changed: what is said of an edit is asked again where it is of what was, in Compare and in Edit's foot
    _cmpChanged() { this._draftSync(); if (this._cmpOn()) this._cmpDraw(); else this._tuneFoot(); },
    // asked for what is there now, unless that is what the answer is for already. The one on the page goes at once; the new one
    // comes a moment after the last change
    _cmpAsk(now) {
      const c = this._cmp, sig = this._cmpSig();
      if (sig === c.sig) { this._cmpFarLook(c); return; }
      const seq = ++c.seq;
      c.sig = sig; c.ones = []; c.i = 0; c.n = 0; c.note = null; c.err = ''; c.since = Date.now(); c.reading = false;
      c.phase = this._tuneNow().dirty.length ? 'run' : 'clean';
      if (c.phase === 'clean') return;
      const go = () => { if (this._cmp === c && c.seq === seq) this._ha.soft(this._cmpWork(c, seq), 'comparing an edit with what is saved', null); };
      if (now) go(); else this._clock.after('cmp', 350, go);
    },
    async _cmpWork(c, seq) {
      const mine = () => this._cmp === c && c.seq === seq;
      try {
        const n = this._tuneNow(), extras = await this._tuneExtras(n.dirty);
        if (!mine()) return;
        const edit = cmpEdit(extras), ones = !edit.ids.length ? null : await (c.src === 'history' ? this._cmpHistory(c, mine, edit) : this._cmpChecks(c, mine, edit));
        if (!mine()) return;
        c.ones = this._cmpPart(ones || [], n.dirty);
        c.phase = ones ? 'done' : 'none';
        c.lost = !edit.ids.length;
        const top = cmpFirst(c.ones);
        c.sel = top ? top.id : null;
        c.work = { seq, edit };
        c.far = { on: !!c.far && c.far.on, turn: 0, phase: 'read', list: [], ones: new Map(), marks: new Map(), ps: c.far ? c.far.ps : new Map(), missed: '', err: '' };
        await this._cmpFar(c, true);
        if (!mine()) return;
      } catch (e) { if (!mine()) return; c.phase = 'err'; c.err = errText(e); }
      this._cmpDraw();
    },
    /* ---------- (0.39.0b4) the other functions a change reaches. A helper's setting or an automation changed here can be what
       another function goes by: its own checks say whether it still does what they hold it to. Which functions is read from the
       whole home (the Map's own read and model); their checks are run when asked, on the same two versions.
       c.far, of the edit in hand { on: asked to check them, phase: read | none | ask | run | done | err, turn: the run in hand,
               list: [{ label, steps, path, from, n }], home: which piece is in which function, as the list was read from,
               ones: Map(label → its checks' outcomes), marks: Map(label → what those are of, its _checksMark), ps: Map(label → what
               a run keeps), missed, err } */
    // read: which functions, too; else only the checks that have no answer for how things are now
    async _cmpFar(c, read) {
      const far = c.far, w = c.work, turn = ++far.turn, mine = () => this._cmp === c && c.far === far && c.seq === w.seq && far.turn === turn;
      try {
        if (read) {
          Object.assign(far, { phase: 'read', home: this._cmpHome(), missed: '', err: '' });
          this._cmpDraw();
          if (!(await this._cmpFarRead(c, far, mine)) || !mine()) return;
        }
        far.list.forEach((f) => { f.n = this._checksOf(f.label).length; });
        far.phase = !far.list.length ? 'none' : !far.on || !far.list.some((f) => f.n) ? 'ask' : 'run';
        for (const f of far.phase === 'run' ? far.list : []) {
          const p = far.ps.get(f.label) || { label: f.label, base: new Map(), baseSig: '' };
          far.ps.set(f.label, p);
          // (one changed while it was being tried is tried again: what came of it is of what was)
          for (let mark = this._checksMark(f.label); this._checksOf(f.label).length && far.marks.get(f.label) !== mark; mark = this._checksMark(f.label)) {
            const ones = await this._cmpChecks(p, mine, w.edit);
            if (!mine()) return;
            far.ones.set(f.label, ones || []); far.marks.set(f.label, mark);
          }
        }
        if (far.phase === 'run') far.phase = 'done';
      } catch (e) { if (!mine()) return; far.phase = 'err'; far.err = errText(e); }
      this._cmpDraw();
    },
    // which piece is in which function: where another change of that is, the functions reached are read again
    _cmpHome() { return canon([this._data.functions, this._ents.filter((e) => (e.labels || []).length).map((e) => [e.entity_id, this._fnsOfKey(e.entity_id)]).filter(([, l]) => l.length).sort((a, b) => (a[0] < b[0] ? -1 : 1))]); },
    async _cmpFarRead(c, far, mine) {
      const { of, ids } = c.work.edit, read = await this._usesRead({ live: mine });
      if (!mine()) return false;
      if (!read) { far.phase = 'err'; this._cmpDraw(); return false; }
      const known = (x) => this._known(x);
      // (a changed one is taken with what it names as edited too: what the edit starts to change is reached as well)
      const more = [...of].map(([id, cfg]) => [id, analyze(cfg, id.startsWith('script.'), known).refs]);
      await this._reachPrep(more.flatMap(([, refs]) => refs));
      if (!mine()) return false;
      const extra = new Map(more), logic = read.logic.filter((x) => !x.dormant).map((x) => (extra.has(x.id) ? { id: x.id, refs: (x.refs || []).concat(extra.get(x.id)) } : x));
      const o = { logic, fnsOf: (id) => this._fnsOfKey(id), reached: (r) => this._reached(r), sources: read.sources, states: this._hass.states, functions: this._data.functions.slice() };
      const reach = reachOf(ids, o, c.label);
      far.list = reach.list;
      far.missed = [reach.cut ? T('cmp_far_cut') : '', read.looked.complete ? '' : this._lookedMissed(read.looked)].filter(Boolean).join(' ');
      return true;
    },
    // (0.39.0b9) what another function's checks said is an answer while they, its rules and its pieces are what they were: changed,
    // here or on another board, it goes at once, and is asked again if it was asked for. It stood there as a pass
    _cmpFarLook(c) {
      const far = c.far;
      if (!far || !c.work || c.work.seq !== c.seq) return;
      const old = [...far.marks].filter(([l, mark]) => mark !== this._checksMark(l)).map(([l]) => l), moved = far.home !== this._cmpHome();
      old.forEach((l) => { far.ones.delete(l); far.marks.delete(l); });
      const first = far.list.some((f) => { const n = this._checksOf(f.label).length, was = f.n; f.n = n; return was !== n && !far.marks.has(f.label); });
      if (!moved && !old.length && !first) return;
      if (moved || far.phase === 'done' || far.phase === 'run' || far.phase === 'ask') this._ha.soft(this._cmpFar(c, moved), 'the checks of the other functions a change reaches', null);
    },
    // asked to check them too: from here on they are checked with every change, like the function's own
    // (0.39.0b4) whether a check has anything to say of a change: it runs one of the changed automations or scripts (its own piece,
    // or one fetched on the way), or it starts from or reads a helper whose settings changed. One that doesn't comes out the
    // same whatever is changed, and that is no word on the change
    // (0.39.2) ... or it goes by a helper that is worked out in another way, and doesn't set that by hand
    _cmpCovers(ck, items, runs, cfgs, edit) {
      const known = (x) => this._known(x), has = (r, id) => !!(r && r.eng && r.eng.items && r.eng.items.has(id));
      return [...cfgs.keys(), ...edit.gone].some((id) => runs.some((r) => has(r, id)))
        || Object.keys(edit.made).concat(edit.gone).some((h) => !(ck.steps || []).some((s) => s.op === 'set' && s.id === h) && runs.some((r) => !!r && ((r.eng && r.eng.reads.has(h)) || (r.log || []).some((e) => e.key === h))))
        || Object.keys(edit.attrs).some((h) => !!(ck.start || {})[h] || items.some((x) => analyze(x.cfg, x.id.startsWith('script.'), known).refs.some((r) => r.ref === h)));
    },
    _cmpFarGo() {
      const c = this._cmp;
      if (!c || !c.far || !c.work || c.phase === 'run') return;
      c.far.on = true;
      this._ha.soft(this._cmpFar(c, false).then(() => { if (this._cmp === c && c.far && c.far.phase === 'done') this._cmpFocus('.cmpfar h4'); }), 'the checks of the other functions a change reaches', null);
      this._cmpDraw();
    },
    // its part of the page: which functions, why each, and what their checks say
    _cmpFarHtml(c) {
      const far = c.far;
      if (!far || c.phase !== 'done' && c.phase !== 'none') return '';
      const sec = (body) => `<section class="fbsec cmpfar" data-key="far" data-phase="${far.phase}"><h4 tabindex="-1">${T('cmp_far_h')}</h4>${body}</section>`;
      const miss = far.missed ? `<p class="muted cmpfmiss">${esc(far.missed)}</p>` : '';
      if (far.phase === 'read') return sec(`<p class="muted" role="status">${T('cmp_far_read')}</p>`);
      if (far.phase === 'err') return sec(`<p class="muted" role="status">${T('cmp_far_err')}${far.err ? ' ' + esc(far.err) : ''}</p>`);
      if (far.phase === 'none') return sec(`<p class="muted">${T('cmp_far_none')}</p>${miss}`);
      const way = (f) => (f.steps === 0 ? T('cmp_far_part', { name: `<b>${esc(this._boxName(f.from))}</b>` }) : T('cmp_far_way', { way: this._fmWay(f.path) }));
      const nChecks = far.list.reduce((a, f) => a + f.n, 0), withChecks = far.list.filter((f) => f.n).length;
      const rows = far.list.map((f) => {
        // (only the checks that run what was changed say anything of it: the others are counted, never called a pass)
        const all = far.ones.get(f.label), ones = all ? all.filter((x) => x.covers) : null, blind = all ? all.length - ones.length : 0, worst = ones && ones.length ? cmpWorst(ones.map((x) => x.outcome).filter(Boolean)) : null;
        const state = !f.n ? tag(T('cmp_far_nochecks'), 'neutral') : ones ? (!ones.length ? tag(T('cmp_far_blind_w'), 'amber') : worst ? tag(OUT[worst][0](), OUT[worst][1]) : tag(T('cmp_o_same'), 'green')) : far.phase === 'run' ? tag(T('cmp_far_running'), 'neutral') : tag(P('cmp_far_n', f.n), 'neutral');
        // (what changes for it, said: the checks nothing changed for are a count)
        const told = ones ? ones.filter((x) => x.outcome && x.outcome !== 'same' && x.outcome !== 'idle') : [], calm = ones ? ones.length - told.length : 0;
        const unseen = all && blind ? `<p class="muted cmpfblind">${esc(ones.length ? P('cmp_far_blind_some', blind) : P('cmp_far_blind', blind))}</p>` : '';
        const detail = unseen + told.map((x) => `<div class="cmpfone" data-check="${esc(x.id)}"><p class="cmpfck">${esc(x.name)}</p><div class="cmprows">${x.rows.filter((r) => r.outcome !== 'same' && r.outcome !== 'idle').map((r) => this._cmpRowHtml(x, r)).join('')}</div></div>`).join('')
          + (ones && calm ? `<p class="muted cmpfcalm">${esc(told.length ? P('cmp_far_calm_more', calm) : P('cmp_far_calm', calm))}${ones.some((x) => cmpDiffers(x) && !told.includes(x)) ? ' ' + T('cmp_s_diff') : ''}</p>` : '');
        return `<div class="cmpfn" data-key="far-${esc(f.label)}" data-fn="${esc(f.label)}" data-out="${esc(worst || '')}"><div class="cmponeh"><h4>${esc(this._fnName(f.label))} ${state}</h4></div><p class="cmpfway">${way(f)}</p>${detail}</div>`;
      }).join('');
      const bare = far.list.length - withChecks, seen = [...far.ones.values()].filter((l) => l.some((x) => x.covers)).length, unseenFns = far.ones.size - seen;
      const lead = far.phase === 'done' ? `${P('cmp_far_reach', far.list.length)} ${[seen ? P('cmp_far_checked', seen) : '', unseenFns ? P('cmp_far_blind_n', unseenFns) : '', bare ? P('cmp_far_unchecked', bare) : ''].filter(Boolean).join(', ')}.`
        : far.phase === 'run' ? T('cmp_far_run') : nChecks ? P('cmp_far_ask', far.list.length) : P('cmp_far_ask_0', far.list.length);
      const go = far.phase === 'ask' && nChecks ? `<p>${btn({ act: 'cmp-far', icon: 'mdi:play-box-multiple-outline', text: P('cmp_far_go', nChecks) })}</p>` : '';
      return sec(`<p class="cmpflead" role="status">${esc(lead)}</p>${rows}${go}${miss}`);
    },
    // how many of the functions it reaches have nothing that says anything of it: not tried, no checks, or none that runs what was changed
    _cmpFarBare(c) { const far = c.far; return far && (far.phase === 'ask' || far.phase === 'done') ? far.list.filter((f) => !(far.ones.get(f.label) || []).some((x) => x.covers)).length : 0; },
    // the worst that came of the other functions' checks, for the head: null where none were run
    _cmpFarWorst(c) { const far = c.far; return far && far.phase === 'done' ? cmpWorst([...far.ones.values()].flat().filter((x) => x.covers).map((x) => x.outcome).filter(Boolean)) : null; },
    /* ---------- (0.39.0) said in Edit's foot by itself: nobody has to know to ask
       _cmpPre { key, label, sig: what it is for, phase: run | done | none | err, n: the checks, worst, diff, base, baseSig } */
    // (0.39.2) n: what is changed: what is open in Edit, or what the bar over the board is about (key '@bar')
    _cmpPreAsk(n = this._tuneNow()) {
      const was = this._cmpPre;
      if (!n || !n.dirty.length || n.stale) { this._cmpPre = null; return; }
      const sig = this._cmpPreSig(n);
      if (was && was.sig === sig) { was.key = n.key; return; }
      const p = this._cmpPre = { key: n.key, label: n.label, sig, phase: 'run', since: Date.now(), n: 0, i: 0, base: was ? was.base : new Map(), baseSig: was ? was.baseSig : '' };
      if (!this._checksOf(n.label).length) { p.phase = 'none'; return; }
      // (a moment after the last change: a value being typed isn't tried at every letter)
      this._clock.after('cmp-pre', 500, () => { if (this._cmpPre === p) this._ha.soft(this._cmpPreWork(p), 'an edit tried on the saved checks, for Edit\'s foot', null); });
    },
    // the same for what the bar over the board is about, while Edit isn't open
    _cmpPreBar(label, n) { if (n || (this._cmpPre && this._cmpPre.key === '@bar')) this._cmpPreAsk(this._draftNow(label)); },
    _cmpPreSig(n) { return canon([n.label, n.dirty.map((t) => [t.key, t.draft, t.base, !!t.gone]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), this._checksMark(n.label)]); },
    _cmpPreOf(p) { return p.key === '@bar' ? this._draftNow(p.label) : this._tuneNow(); },
    // (0.39.2) what has been tried of these changes and would newly break, by name; nothing is tried for it. Only what stands: of the changes, the checks and the
    // pieces as they are now
    _cmpBreaks(label) {
      const c = this._cmp, p = this._cmpPre, out = new Set(), n = p && p.label === label ? this._cmpPreOf(p) : null;
      const put = (l, fn) => (l || []).filter((x) => x.outcome === 'broken').forEach((x) => out.add((x.name || T('dft_ask_hist')) + (fn ? ` (${fn})` : '')));
      if (n && p.phase === 'done' && p.sig === this._cmpPreSig(n)) p.broken.forEach((x) => out.add(x));
      if (c && c.label === label && c.phase === 'done' && c.sig === this._cmpSig()) { put(c.ones); if (c.far && c.far.phase === 'done') c.far.ones.forEach((l, f) => put(l.filter((x) => x.covers), this._fnName(f))); }
      return [...out];
    },
    // (0.39.2) a piece of the edit that can't be tried: what came of the rest is no answer of the whole
    _cmpPart(ones, dirty) {
      const lost = dirty.filter((t) => t.lost);
      if (lost.length) ones.forEach((r) => { r.same = null; if (r.outcome === 'broken') return; r.outcome = 'cant'; r.unsure = r.unsure || T('cmp_not_entry', { name: lost.map((t) => t.name).join(', ') }); });
      return ones;
    },
    async _cmpPreWork(p) {
      const mine = () => this._cmpPre === p;
      try {
        const n = this._cmpPreOf(p), extras = n && p.sig === this._cmpPreSig(n) ? await this._tuneExtras(n.dirty) : null;
        if (!extras || !mine()) return;
        const edit = cmpEdit(extras), ones = edit.ids.length ? await this._cmpChecks(p, mine, edit) : null;
        if (!mine()) return;
        this._cmpPart(ones || [], n.dirty);
        p.broken = (ones || []).filter((x) => x.outcome === 'broken').map((x) => x.name);
        p.worst = cmpWorst((ones || []).map((x) => x.outcome).filter(Boolean)); p.diff = (ones || []).find((x) => x.first) || (ones || []).find(cmpDiffers) || null; p.same = cmpSame(ones || []); p.phase = ones && p.worst ? 'done' : edit.ids.length ? 'none' : 'lost';
      } catch (e) { if (!mine()) return; p.phase = 'err'; }
      if (!this._cmpOn()) this._tuneFoot();
    },
    // its line: what came of it in a word, and the way to all of it (always there once something is changed)
    _cmpPreHtml() {
      const p = this._cmpPre;
      if (!p) return '';
      // (0.39.0b8) the ways to try a change, in one place: what would come of it leads, the sandbox is the second
      const line = (cls, icon, words, b) => `<div class="tpre ${cls}" data-phase="${p.phase}">${icon ? `<ha-icon icon="${icon}" aria-hidden="true"></ha-icon>` : ''}<span class="tprew" role="status">${words}</span><span class="tpreb">${btn({ kind: 'secondary', act: 'cmp-open', icon: 'mdi:compare-horizontal', text: b, title: T('cmp_btn_t') })}${btn({ kind: 'text', act: 'tune-try', icon: 'mdi:flask-outline', text: T('tune_try') })}</span></div>`;
      if (p.phase === 'run') return line('', '', working(T('cmp_pre_run'), p.since), T('cmp_btn'));
      if (p.phase === 'err') return line('', 'mdi:help-circle-outline', T('cmp_pre_err'), T('cmp_btn'));
      if (p.phase === 'lost') return line('', 'mdi:help-circle-outline', esc(T('cmp_lost_t', { name: this._cmpLost() })), T('cmp_btn'));
      if (p.phase === 'none') return line('', 'mdi:clipboard-off-outline', this._cmpHist() ? T('cmp_pre_none_hist') : T('cmp_pre_none'), this._cmpHist() ? T('cmp_pre_try_hist') : T('cmp_btn'));
      return line('v-' + p.worst, OUT[p.worst][2], `${P('cmp_pre_on', p.n)} <b>${OUT[p.worst][0]()}</b>${['same', 'idle', 'already'].includes(p.worst) ? '. ' + (p.diff ? this._cmpDiffSays(p.diff) : p.same ? T('cmp_pre_nodiff') : T('cmp_pre_nodiff_cant')) : '.'}`, T('cmp_pre_see'));
    },
    // the function's saved checks, on both
    async _cmpChecks(c, mine, edit) {
      const out = [], own = this._checksOf(c.label);
      if (!own.length) return null;
      c.n = own.length;
      const run = await this._judge.open(c.label, own, { also: edit.also }), list = run.held, on = run.mark;
      // (what was changed, whether or not the check lists it: a script of this function that another function's automation runs)
      const cfgs = edit.of, sig = on + canon([edit.was, edit.gone]);
      // (kept while they are of the same helpers begun again: those are, in the saved version too)
      if (c.baseSig !== sig) { c.base.clear(); c.baseSig = sig; }
      let drawn = Date.now();
      for (let i = 0; i < list.length && mine(); i++) {
        const ck = list[i], items = run.items[i], k = canon(ck);
        try {
          const was = c.base.get(k) || await run.side(i, { made: edit.was, apart: edit.gone });
          if (!mine()) return null;
          c.base.set(k, was);
          const now = await run.side(i, { items: edit.items(items), attrs: edit.attrs, cfgs, made: edit.made, gone: edit.gone });
          out.push(Object.assign(cmpPut(ck, was, now), { covers: this._cmpCovers(ck, items, [was, now], cfgs, edit) }));
        } catch (e) { out.push({ id: ck.id, name: ck.name, at: ck.at, end: ck.at, c: ck, rows: ck.expect.map((x, j) => ({ x, i: j, outcome: 'cant', saved: null, edited: null })), diffs: [], rest: [], same: null, first: null, unknown: [], unsure: errText(e), outcome: 'cant' }); }
        c.i = i + 1;
        // (many, or long ones: the page has its turn now and then, how far it is shows, and Cancel is heard)
        if (Date.now() - drawn > 100) { this._cmpDraw(); await this._clock.sleep(0); drawn = Date.now(); }
      }
      return out;
    },
    // recorded history, as a scenario of its own: what the home went through from a quiet moment some days back until now, on
    // both. The rules of the function's checks hold on any day, so they are held to it too (how many times something should happen is said of
    // one scenario, not of days)
    async _cmpHistory(c, mine, edit) {
      if (!this._cmpHist()) return null;
      c.n = 1;
      const rules = this._rulesOf(c.label).filter((x) => x.k !== 'times');
      const tz = this._hass.config && this._hass.config.time_zone, now = Date.now(), about = [...new Set(rules.flatMap(ruleEnts))];
      const lost = this._fnRulesCut(c.label), one = Object.assign({ id: 'history', name: '', at: now, start: {}, items: [], steps: [], answers: [], expect: rules }, lost.length ? { cut: lost } : {});
      const run = await this._judge.open(c.label, [one], { also: edit.also, alone: true }), items = run.items[0], ed = edit.items(items), o = await run.of(0);
      // (0.39.2) what the recorder has of a helper whose settings are edited, and of all that follows it, is what the saved settings came to: it happens to
      // neither version. Both work it out, from what it goes by. One that keeps something of its own, or that something starts, can't be: that isn't known
      const both = Object.assign({}, o.derived, edit.made), again = madeAgain(both, Object.keys(edit.made).concat(edit.gone)), out = new Set(again.anew), goBy = [...out].flatMap((k) => [both[k], edit.was[k]].flatMap((d) => (d && d.reads) || []));
      const from = cmpStart(now, c.days, this._tuneChangeRows(new Set()).times, tz), more = new Set(about.concat(goBy));
      let H, hist, h, r, own = 0, told = 0, took = [], apart = [];
      // (0.39.0) presses, tags and the like: the recorder has them, though its history doesn't. (0.39.0b16) And whose doing each change was, of
      // what these automations set or ask that of
      const at = (reading) => { c.reading = reading; if (this._cmp === c) this._cmpDraw(); };
      at(true);
      const hears = sbxHears(items.concat(ed)), got = await this._sbxPastOf(hears, from, now, this._sbxHistOf(items.concat(ed), [], out).whose), pe = sbxPast(got, hears, items, ed);
      if (!mine()) return null;
      // what a run turns out to read besides (in a value it works out, say) is asked for too, and it is run again
      for (let round = 0; round < 3; round++) {
        H = this._sbxHistOf(items.concat(ed), [...more, 'sun.sun'], out);
        try { hist = await H.read(from, now); } catch (e) { throw new Error(T('sbx_hist_none')); }
        if (!mine()) return null;
        const all = [...new Set(H.inputs.concat(H.outputs))].filter((k) => k !== 'sun.sun'), sun = cmpSun(hist['sun.sun'], this._hass.states['sun.sun'], from);
        h = sbxHistory(hist, { inputs: all, outputs: [], autos: H.autos, scripts: H.scripts, from, to: now, events: pe.events, starts: pe.starts, whose: got ? got.whose : {}, short: this._sbxPastEnd(got) });
        const raw = Object.assign({}, one, { at: from, start: Object.assign({}, h.start, sun ? { 'sun.sun': Object.assign(sun, { recorded: true }) } : {}), items: items.map((x) => x.id), steps: h.steps });
        at(false);
        const theirs = await cmpOwnOut(raw, Object.assign({}, o, { items, derived: Object.assign({}, o.derived, edit.was) }), H.writes, mine);
        if (!theirs) return null;
        const { own: n, told: by, took: left, apart: loose, ...ck } = theirs;
        own = n; told = by; took = left; apart = loose;
        if (!mine()) return null;
        r = cmpRecordPut(cmpPut(ck, await run.side(0, { made: edit.was, apart: edit.gone }, ck), await run.side(0, { items: ed, attrs: edit.attrs, made: edit.made, gone: edit.gone }, ck)), raw, took);
        if (!mine()) return null;
        const also = [r.saved, r.edited].flatMap((x) => x.gaps.filter((g) => g.why === 'uncaptured').flatMap((g) => g.ids)).filter((id) => this._hass.states[id] && !all.includes(id) && !more.has(id) && !out.has(id));
        if (!also.length) break;
        also.forEach((id) => more.add(id));
        at(true);
      }
      // what they go by and the recorder doesn't have, or has only from later on: that part isn't known, whatever came of it
      const unk = H.inputs.filter((id) => id !== 'sun.sun' && h.known[id] !== 'yes').map((id) => ({ id, never: h.known[id] !== 'late', first: true, until: h.known[id] === 'late' ? histT(hist[id][0]) : null }));
      // (0.39.0b16) ... and what the record says a run of theirs did, where no run here is known to be that one (compare.js cmpOwnOut, apart)
      unk.push(...pe.unknown.map((x) => ({ id: x.id, past: x })), ...[...new Set(apart.map((x) => x.by))].map((id) => ({ id, past: { id, why: 'apart', t: apart.find((x) => x.by === id).t } })));
      again.held.filter((id) => all0(H).includes(id)).forEach((id) => { if (!unk.concat(r.unknown).some((u) => u.id === id)) unk.push({ id, never: true, first: true, until: null }); });
      cmpUnknown(r, unk);
      // (0.39.0b8) ran: how many runs came of it, in both versions: with nothing recorded, a time of day can still start one
      const ran = [r.saved, r.edited].reduce((n, x) => n + x.log.filter((e) => e.kind === 'trigger').length, 0);
      r.history = { from, to: h.until, cut: h.cut, capped: H.capped, n: h.n, own, told, took, starts: h.starts, ran, cover: h.cover, startsOf: h.startsOf, kept: got ? sbxHeardFrom(hears, got, from) : [] };
      c.i = 1;
      return [r];
    },

    /* ---------- in words */
    // a moment of a scenario: 05:00, 05:00:30; with its day where the scenario is longer than one
    _cmpWhen(ms, one) {
      const o = { tz: this._hass.config && this._hass.config.time_zone, secs: 'if' }, t = timeText(ms, o);
      return !one || one.end - one.at < 25 * 36e5 ? t : `${dayText(ms, Object.assign({ weekday: true }, o))}, ${t}`;
    },
    // for how long: to the minute from an hour on (exact: to the second, where the seconds are the difference)
    _cmpFor(ms, exact) { return fmtDiffDur(ms >= 36e5 && !exact ? Math.round(ms / 6e4) * 60 : Math.round(ms / 1000)); },
    // one thing it did: "Den light on: Den light → On"
    _cmpDid(x, log) {
      const by = x.by, who = by ? this._boxName(by) : '', what = x.e.kind === 'state' ? `${this._boxName(x.key)}${this._fmtChange(x.e)}` : unhtml(this._cmpOther(x.e, x.key));
      return who ? T('cmp_did', { who, what }) : what;
    },
    // (0.39.0b16) to: the one of those it is for that is meant, where it is told of each (compare.js cmpEffects)
    _cmpOther(e, to) {
      const d = e.data || {}, of = (e.ents || []).filter((k) => !k.includes(':')), ents = (to && of.includes(to) ? [to] : of).map((k) => this._boxName(k)).join(', ');
      if (e.kind === 'mqtt') return `MQTT ${esc(e.text)}`;
      if (e.kind === 'event') return T('sbx_event_x', { type: esc(e.text) });
      return e.msg && (d.message || d.title) ? T('sbx_would_say', { text: esc(String(d.title || d.message).slice(0, 80)) }) + (ents ? ' ' + T('cmp_msg_to', { name: esc(ents) }) : '') : esc(e.svc + (ents ? ': ' + ents : ''));
    },
    _cmpSide(f, side) { return f[side].length ? f[side].map((x) => this._cmpDid(Object.assign({ by: f.root }, x))).join('; ') : T('cmp_nothing'); },
    // a value of each version: "As saved: … With your change: …"
    // (sides: what the two are called where they aren't what is saved and the edit: a saved version and now)
    _cmpTwo(a, b, sides) { const [x, y] = sides || [T('cmp_saved'), T('cmp_edited')]; return `<span class="cmpsv"><b>${esc(x)}:</b> ${a}</span> <span class="cmped"><b>${esc(y)}:</b> ${b}</span>`; },
    // what the answer is about, in a sentence: "Den light and Vacation are on together for 10 min. The rule allows 5 s."
    _cmpAbout(one, r, at) {
      const x = r.x, bold = (k, a) => `<b>${esc(this._subjName(k, a))}</b>`, name = bold(x.id, x.attr), st = (k, s, a) => esc(String(this._subjVal(k, a, s)).toLowerCase());
      if (!isRule(x)) return x.k === 'state' && at ? T('cmp_ab_state', { name, got: at.got == null ? T('cmp_nothing') : st(x.id, at.got), want: st(x.id, x.state) }) : at && at.got != null ? this._expText(x, at.got, at) + '.' : this._expText(x) + '.';
      if (!at || at.at == null) return this._ruleText(x) + '.';
      const d = `<b>${esc(this._cmpFor(at.to - at.at))}</b>`, may = x.secs ? T('cmp_ab_may', { dur: `<span class="cmpt">${esc(fmtDiffDur(x.secs))}</span>` }) : T('cmp_ab_may_0');
      if (x.k === 'apart') {
        const is = st(x.id, x.is, x.attr), otherIs = st(x.other, x.otherIs, x.otherAttr), other = bold(x.other, x.otherAttr);
        return (is === otherIs ? T('cmp_ab_apart', { name, other, is, d }) : T('cmp_ab_apart_2', { name, is, other, otherIs, d })) + ' ' + may;
      }
      return T('cmp_ab_broke', { rule: this._ruleText(x), how: `<b>${esc(this._ruleBroke(x, at, one))}</b>` });
    },
    // one thing done, as a person says it: "Dawn light turns Den light on" (bare: its values are said after it)
    _cmpDoes(root, x, bare) {
      const who = root ? `<span class="cmpby" title="${esc(root)}">${esc(this._boxName(root))}</span>` : '', e = x.e, on = e.kind === 'state' && (e.to === 'on' || e.to === 'off') && !attrOnly(e);
      const ent = `<span class="cmpen" title="${esc(x.key)}">${esc(this._boxName(x.key))}</span>`;
      if (who && on) return e.to === 'on' ? T('cmp_turns_on', { who, what: ent }) : T('cmp_turns_off', { who, what: ent });
      const what = e.kind === 'state' ? ent + esc(bare ? ` → ${this._fmtState(e.key, e.to)}` : this._fmtChange(e)) : this._cmpOther(e, x.key);
      return who ? T('cmp_did', { who, what }) : what;
    },
    // (0.39.0b11) values that differ, as they are with the change: "brightness 220 instead of 40"
    _cmpVals(key, vals) {
      const v = (attr, x) => `<b>${x == null ? T('cmp_val_none') : esc(String(this._subjVal(key, attr, x)).toLowerCase())}</b>`;
      return vals.slice(0, 3).map((x) => T('cmp_val', { attr: esc(attrName(this._hass, this._hass.states[key], x.attr).toLowerCase()), now: v(x.attr, x.edited), was: v(x.attr, x.saved) })).join(', ');
    },
    // the first difference in words, with what became of it: earlier, later, new, or not any more; and done with other values
    _cmpFirstSays(one) {
      const f = one.first;
      if (f.kind === 'order') return this._cmpRestSays(one, f, false);
      const m = cmpMoved(one);
      if (m.side === 'both') return this._cmpTwo(this._cmpNames(f, 'saved'), this._cmpNames(f, 'edited'), one.sides);
      const what = this._cmpDoes(f.root, m.x, m.vals.length > 0), side = m.side === 'vals' ? 'edited' : m.side, more = f[side].length > 1 ? ' ' + P('cmp_m_more', f[side].length - 1) : '', vals = m.vals.length ? this._cmpVals(f.key, m.vals) : '';
      if (m.side === 'vals') return T('cmp_m_vals', { what, vals });
      if (m.twin != null) {
        const d = `<b>${esc(this._cmpFor(Math.abs(m.twin - f.t)))}</b>`, early = m.side === 'edited';
        return (vals ? (early ? T('cmp_m_earlier_v', { what, d, vals }) : T('cmp_m_later_v', { what, d, vals })) : early ? T('cmp_m_earlier', { what, d }) : T('cmp_m_later', { what, d })) + more;
      }
      return (m.side === 'edited' ? T('cmp_m_new', { what }) : T('cmp_m_gone', { what })) + more;
    },
    // what it is broken by, as it begins: "Vacation turns on"
    _cmpBreakSays(one, side, b) {
      // (0.39.0b16: each side of the rule as what it is of, its state or an attribute of it)
      const hit = ruleSubjects(b.x).map((y) => ({ k: y.id, a: y.attr || null, s: cmpLane(one, side, y.id, y.attr || null).find((l, i) => i > 0 && b.r.lid != null && l.lid === b.r.lid) })).find((y) => y.s), e = !hit && b.r.lid != null && one[side].log.find((x) => x.id === b.r.lid);
      return e ? this._cmpOther(e) : hit ? `<span class="cmpen" title="${esc(hit.k)}">${esc(this._subjName(hit.k, hit.a))}</span> → ${esc(hit.a ? String(this._subjVal(hit.k, hit.a, hit.s.s)) : this._fmtState(hit.k, hit.s.s))}` : '';
    },
    // why neither version breaks what was broken in the record. as: what they take for granted (compare.js cmpRecordPut)
    _cmpRecWhy(one, as) {
      if (!as) return T('cmp_rec_other');
      if (as.brief) return T('cmp_rec_brief');
      const name = `<b title="${esc(as.id)}">${esc(this._subjName(as.id, as.attr))}</b>`, to = `<b>${esc(as.attr ? this._valLow(this._subjVal(as.id, as.attr, attrStr(as.to))) : this._stLow(as.id, String(as.to)))}</b>`, t = esc(this._cmpWhen(as.t, one));
      // (after 0.39.0b15) whose value it is: what the record is held to is what the saved version set, and the edited one may set another
      const has = `<b>${as.then == null ? T('cmp_val_none') : esc(as.attr ? this._valLow(this._subjVal(as.id, as.attr, as.then)) : this._stLow(as.id, as.then))}</b>`;
      const head = as.both ? T('cmp_rec_both', { name, to, t }) : T('cmp_rec_saved', { name, to, t, has });
      // (0.39.0b16: known to be theirs, so what is open is how the device went about it)
      if (as.by) return head + ' ' + T('cmp_rec_theirs', { who: esc(this._boxName(as.by)) });
      return head + ' ' + (as.way ? T('cmp_rec_guess') : as.late == null ? T('cmp_rec_unseen') : T('cmp_rec_slow', { d: esc(this._cmpFor(as.late)) }));
    },
    // one expectation: its outcome, what it is, and when it was broken in which version
    // (calm: a thing that comes out otherwise and is no fault: said without the word for one)
    _cmpRowHtml(one, r, calm) {
      const [word, tone] = OUT[r.outcome], x = r.x, rule = isRule(x);
      const at = (v) => (v && v.at != null ? esc(this._ruleBroke(x, v, one)) : T('cmp_holds'));
      const got = (v) => (v && v.got != null ? (x.k === 'state' || (x.k === 'attr' && v.got !== 'none') ? T('cmp_ends', { state: esc(String(this._subjVal(x.id, x.attr, v.got)).toLowerCase()) }) : this._ranGot(v.got, v, x.k)) : '');
      const un = one.unknown.slice(0, 3), unk = un.map((u) => this._boxName(u.id)).join(', '), going = un.length > 0 && un.every((u) => u.going);
      // (can't be told, though what one version did is known: that is said)
      const half = r.outcome === 'cant' && rule && r.told && r.told.some((x) => x === false) ? this._cmpTwo(...['saved', 'edited'].map((v, i) => (r.told[i] == null ? T('cmp_unknown') : at(r[v]))), one.sides) : '';
      const sub = r.outcome === 'cant' ? half + esc(unk ? (going ? T('cmp_cant_going', { what: unk }) : T('cmp_cant_of', { what: unk })) : cap(one.unsure || T('cmp_cant_row'))) : r.outcome === 'same' || r.outcome === 'idle' ? '' : rule ? this._cmpTwo(at(r.saved), at(r.edited), one.sides) : this._cmpTwo(r.saved.ok ? T('cmp_holds') : got(r.saved), r.edited.ok ? T('cmp_holds') : got(r.edited), one.sides);
      // (0.39.0b13) broken in what was recorded, and by neither version here: said, with why it may be
      const rec = r.rec ? `<p class="cmprec">${T('cmp_rec', { how: esc(this._ruleBroke(x, r.rec, one)) })} ${this._cmpRecWhy(one, r.rec.as)}</p>` : '';
      return result({ key: `${one.id}|${r.i}`, how: calm ? 'differs' : HOW[r.outcome], cls: `cmpr cmpr-${calm ? 'calm' : r.outcome}`, title: `${calm ? '' : tag(word(), tone) + ' '}<span class="cmpx">${this._expText(x)}</span>`, say: (r.rec && r.outcome === 'cant' ? '' : sub) + rec });
    },

    // an outcome as its tag, and the outcomes of many counted (for whoever lists comparisons: a version's dialog)
    _cmpOutTag(o) { return tag(OUT[o][0](), OUT[o][1]); },
    _cmpCounts(rows) { const nOf = (o) => rows.filter((r) => r.outcome === o).length; return CMP_ORDER.filter(nOf).map((o) => tag(`${OUT[o][0]()}: ${nOf(o)}`, OUT[o][1])).join(''); },

    /* ---------- drawn */
    _cmpDraw(now) {
      const c = this._cmp, d = this._$.drawer;
      if (!this._cmpOn()) return;
      this._cmpAsk(now);
      // (a phone: as high as it goes, so that the answer, both moments and the bars are in sight together: _inspFull)
      this._inspWidth();
      const n = this._tuneNow(), ch = this._tuneChangeRows(c.seen), hist = this._cmpHist(), checks = this._checksOf(c.label).length;
      // (0.39.0b10) the change itself, then what it is tried on: a line each, their headings for a screen reader
      const val = (v) => `<div class="cmpval" data-key="${esc(v.key)}"><span class="cmpvn"><b>${esc(v.name)}</b><span class="cmpvt">${esc(v.what)}: ${v.same ? esc(T('cmp_as_saved', { v: v.was })) : `${esc(v.was)} → ${esc(v.now)}`}</span></span>${v.knob}</div>`;
      const change = `<section class="cmpch" data-key="ch" aria-label="${T('cmp_h_change')}">${ch.vals.map(val).join('')}${ch.more.length ? `<ul class="cmpmore">${ch.more.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>`;
      const src = `<div class="cmpsrcs" data-key="src">${seg({ act: 'cmp-src', value: c.src, label: T('cmp_h_on'), options: [['checks', esc(checks ? P('cmp_src_checks', checks) : T('cmp_src_checks_0'))], ['history', T('cmp_src_hist')]] })}`
        + `${c.src === 'history' && hist ? seg({ act: 'cmp-days', value: String(c.days), label: T('cmp_days_a'), options: DAYS.map((x) => [String(x), P('cmp_days', x)]) }) : ''}</div>`;
      const to = c.from ? T('tw_back_studio') : c.bar ? T('cmp_to_board') : T('cmp_to_edit'), foot = `<footer class="dft tfoot cmpf"><div class="tfrow"><div class="dftl">${btn({ kind: 'text', act: 'cmp-back', icon: 'mdi:arrow-left', text: !c.from && c.phase === 'run' ? T('cancel') : to })}</div><div class="dftr">${c.phase === 'clean' ? `<span class="dreason" id="tunewhy">${T('tune_why_none')}</span>` : n.stale ? `<span class="dreason" id="tunewhy">${T('tune_why_stale')}</span>` : ''}${c.bar ? '' : this._tuneDone(c.phase === 'clean' || !!n.stale)}</div></div></footer>`;
      this._put(d, `<div class="dhead">${btn({ kind: 'icon', act: 'cmp-back', icon: 'mdi:arrow-left', label: to })}<span class="dtitle">${T('cmp_title', { name: esc(n.name) })}</span>${helpBtn('compare', T('cmp_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + `<div class="tune cmp" data-phase="${c.phase}">${change}${src}<div class="cmpans" data-key="ans">${this._cmpAnswer(c)}</div></div>${foot}`);
      // back from the sandbox: the board as it was, where it was, and the button that led there
      if (c.refocus) {
        c.refocus = false;
        this._clock.cancel('follow');
        if (c.was) { this._view = c.was.view; this._applyView(); this._sel = this._model.nodes.has(c.was.sel) ? c.was.sel : null; this._applyFocus(); }
        this._cmpFocus(`[data-act="cmp-show"][data-at="${c.shown || 'first'}"]`);
      }
    },
    _cmpLost() { const n = this._tuneNow(); return n ? n.dirty.filter((t) => t.lost).map((t) => t.name).join(', ') : ''; },
    _cmpAnswer(c) {
      const say = (cls, icon, head, more = '') => `<div class="cmpv ${cls}" role="status" data-key="v">${icon ? `<ha-icon icon="${icon}" aria-hidden="true"></ha-icon>` : ''}<div><p class="cmpvh">${head}</p>${more}</div></div>`;
      if (c.phase === 'clean') return say('v-none', 'mdi:equal', T('cmp_clean'));
      if (c.phase === 'run') return say('v-run', '', working(c.n > 1 ? T('cmp_run_n', { i: c.i, n: c.n }) : c.reading ? T('cmp_run_read') : T('cmp_run'), c.since)) + this._cmpSaidHtml(c);
      if (c.phase === 'err') return say('v-cant', OUT.cant[2], T('cmp_err', { e: esc(c.err) }));
      if (c.phase === 'none' && c.lost) return say('v-cant', OUT.cant[2], `<b class="cmpw">${T('cmp_lost')}</b> ${esc(T('cmp_lost_t', { name: this._cmpLost() }))}`, `<p class="cmpvs">${T('cmp_none_keep')}</p>`);
      if (c.phase === 'none') return say('v-none', 'mdi:clipboard-off-outline', `<b class="cmpw">${T('cmp_o_none')}</b> ${c.src === 'history' ? T('cmp_none_hist') : this._cmpHist() ? T('cmp_none_checks') : T('cmp_none')}`, `<p class="cmpvs">${T('cmp_none_keep')}</p>`) + this._cmpFarNote(c, null) + this._cmpFarHtml(c);
      const ones = c.ones, one = ones.find((x) => x.id === c.sel) || ones[0], worst = cmpWorst(ones.map((x) => x.outcome).filter(Boolean)), h = one.history, diff = ones.some(cmpDiffers), shows = ones.some((x) => x.first || (x.rest || []).some((d) => d.kind === 'order')), same = cmpSame(ones);
      // the whole, never better than its worst part
      const rows = ones.flatMap((x) => x.rows), many = ones.length > 1;
      // (0.39.0b8) a stretch with nothing in it to try the change on isn't "exactly the same" (lib/looked.js). (0.39.0b9) A rule that
      // could be judged is an answer whatever was recorded: a light that was on the whole time was on for too long
      const events = h ? h.n + h.starts + h.ran : 0, judged = rows.some((r) => r.outcome !== 'idle' && r.outcome !== 'cant');
      const empty = h && looked({ of: events, found: diff || judged ? 1 : 0, failed: worst === 'cant' }) === 'nothing';
      // (a longer stretch, where nothing happened in this one: the way on when that is all there is to say, and a line under it else)
      const more = h && !events && c.days < DAYS[DAYS.length - 1] ? btn({ kind: 'text', act: 'cmp-days', icon: 'mdi:calendar-arrow-left', data: { v: String(DAYS[DAYS.length - 1]) }, text: P('cmp_longer', DAYS[DAYS.length - 1]) }) : '';
      // (0.39.0b11) it stops before now: said under the answer, which is of that part alone, with the way to a stretch it can take whole
      const less = h && h.cut ? DAYS.filter((d) => d < c.days).pop() : null;
      const cutAt = h && h.cut ? `<div class="cmpnr" data-key="cut" role="status"><p>${T('cmp_cut_to', { t: `<b>${esc(this._cmpWhen(h.to, one))}</b>` })}</p>${less ? btn({ kind: 'text', act: 'cmp-days', icon: 'mdi:calendar-arrow-right', data: { v: String(less) }, text: P('cmp_shorter', less) }) : ''}</div>` : '';
      const still = h && !events && !empty && !diff ? `<div class="cmpnr" data-key="still"><p class="muted">${P('cmp_hs_still', c.days)}</p>${more}</div>` : '';
      // ... and with no rule to hold it to, what happens differently comes first: that it can't be judged is a line under it
      const none = h && !rows.length && diff ? `<div class="cmpnr" data-key="norules"><p class="muted">${T('cmp_no_rules')}</p>${btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:ruler', data: { add: '1' }, text: T('chk_rule_add') })}</div>` : '';
      // (what it is about, said: the first of the worst, when it is, and in which check)
      const wOne = ones.find((x) => x.outcome === worst), wRow = wOne && (wOne.rows.find((r) => r.outcome === worst && r.told && r.told[1] === false) || wOne.rows.find((r) => r.outcome === worst)), wAt = wRow && (worst === 'fixed' ? wRow.saved : wRow.edited);
      const inCheck = (x) => (many && x && !x.history ? `<p class="cmpvin">${T('cmp_in', { name: esc(x.name) })}</p>` : ''), line = (t) => (t ? `<p class="cmpvs">${t}</p>` : '');
      // (0.39.0b11) a line that leads to what it goes by, further down
      const to = (t, at, label) => `<p class="cmpvs">${t} <button class="lnk cmplk" ${at} aria-label="${esc(label)}">${T('cmp_to')}</button></p>`, link = (id, t, label) => to(t, `data-act="cmp-to" data-id="${id}"`, label);
      // (can't be told, and nothing by name to say: why, as the sandbox says it)
      const sure = worst === 'cant' && wRow && isRule(wRow.x) && wRow.told && wRow.told[1] === false ? `<p class="cmpvs cmpabout">${T('cmp_cant_but', { t: `<span class="cmpt">${esc(this._cmpWhen(wRow.edited.at, wOne))}</span>` })} ${this._cmpAbout(wOne, wRow, wRow.edited)}</p>${inCheck(wOne)}` : '';
      const why = worst === 'cant' && !wOne.unknown.length && wOne.unsure ? line(esc(cap(wOne.unsure))) : '';
      // (nothing broken, and something happens differently all the same: how much, where that can be said, before the bars)
      const dOne = one.first ? one : ones.find((x) => x.first) || (cmpDiffers(one) ? one : ones.find(cmpDiffers)) || one, moved = diff ? '' : this._cmpStartSays(one);
      const way = (x) => (x === one ? link('what', this._cmpDiffSays(x), T('cmp_to_what')) : to(this._cmpDiffSays(x), `data-act="cmp-sel" data-id="${esc(x.id)}"`, T('cmp_look_a', { name: x.name })));
      const tail = diff ? way(dOne) : line(same ? T('cmp_s_nodiff') : T('cmp_s_nodiff_cant')) + line(moved);
      // (one that can't be told, and another in which what the change does is known: that is said too)
      const known = worst === 'cant' ? ones.find((x) => cmpDiffers(x) && x.outcome !== 'cant') : null;
      const about = known ? way(known) : !wRow || worst === 'cant' ? '' : worst === 'same' ? tail : worst === 'idle' ? line(T('cmp_s_idle')) + tail : `<p class="cmpvs cmpabout">${this._cmpAbout(wOne, wRow, wAt)}</p>${worst === 'already' ? line(T('cmp_s_already')) : ''}${inCheck(wOne)}${worst === 'already' ? tail : ''}`;
      // (0.39.0b11) the functions it reaches that nothing was tried in: beside the answer, which says nothing of them
      const nFar = c.far ? c.far.list.length : 0, bare = this._cmpFarBare(c), farLine = bare && worst !== 'broken' ? link('far', bare === nFar ? P('cmp_sum_far', nFar) : P('cmp_sum_far_some', bare, { of: nFar }), T('cmp_to_far')) : '';
      const t = wAt && wAt.at != null && (worst === 'broken' || worst === 'already') ? `<span class="cmpt">${esc(this._cmpWhen(wAt.at, wOne))}</span>` : '', word = worst ? `<b class="cmpw">${OUT[worst][0]()}</b>` : '';
      const head = worst ? say('v-' + worst, SIGNS[HOW[worst]], (t ? (wOne.end - wOne.at < 25 * 36e5 ? T('cmp_v_at', { what: word, t }) : `${word}: ${t}`) : word) + (worst === 'cant' ? ` ${wOne.unknown.length && wOne.unknown.every((u) => u.going) ? T('cmp_s_cant_going') : wRow && wRow.rec ? T('cmp_s_cant_rec') : T('cmp_s_cant')}` : ''), sure + why + about + farLine)
        : say('v-diff', shows ? 'mdi:swap-horizontal' : diff || !same ? 'mdi:approximately-equal' : 'mdi:equal', shows ? T('cmp_hs_diff') : diff ? T('cmp_hs_rest') : same ? T('cmp_hs_same') : T('cmp_hs_same_cant'), (diff ? link('what', this._cmpDiffSays(dOne), T('cmp_to_what')) : line(moved)) + farLine);
      if (empty) return say('v-none', 'mdi:clipboard-off-outline', `<b class="cmpw">${T('cmp_hs_nothing')}</b> ${P('cmp_hs_quiet', c.days)}`, `<p class="cmpvs">${more || T('cmp_none_keep')}</p>`) + this._cmpFarNote(c, null) + this._cmpFarHtml(c);
      const at = (x) => (x.outcome ? CMP_ORDER.indexOf(x.outcome) : 9);
      // (0.39.0) with many checks, the ones nothing changed for are folded away: what is broken, fixed or can't be told stays in sight
      const calm = ones.filter((x) => !x.history).length > 3 ? ones.filter((x) => (x.outcome === 'same' || x.outcome === 'idle') && x !== one && !x.history && !cmpDiffers(x)) : [], card = (x) => {
        const rules = x.rows.length ? `<div class="cmprows">${x.rows.map((r) => this._cmpRowHtml(x, r)).join('')}</div>` : '', on = x === one;
        if (x.history) return rules;
        return `<div class="cmpone${on && many ? ' on' : ''}" data-key="${esc(x.id)}" data-check="${esc(x.id)}"><div class="cmponeh"><h5>${esc(x.name)}</h5>${many ? btn({ kind: 'text', act: 'cmp-sel', icon: 'mdi:chart-gantt', data: { id: x.id }, text: on ? T('cmp_shown') : T('cmp_look'), disabled: on, label: on ? T('cmp_shown_a', { name: x.name }) : T('cmp_look_a', { name: x.name }) }) : ''}</div>${many && !on && cmpDiffers(x) ? `<p class="cmpdif">${sign('differs')}<span>${this._cmpDiffSays(x)}</span></p>` : ''}${rules}</div>`;
      };
      const sorted = ones.slice().sort((a, b) => at(a) - at(b)), cards = sorted.filter((x) => !calm.includes(x)).map(card).join('') + (calm.length > 1 ? fold({ key: 'cmp-calm', title: P('cmp_more_same', calm.length), body: sorted.filter((x) => calm.includes(x)).map(card).join('') }) : calm.map(card).join(''));
      // (0.39.0b10) what it was tried on, by its number, each with its own results under its name; the rules are the function's, so the
      // way to them is once here
      const ruleBtns = (this._rulesOf(c.label).length ? btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:ruler', text: T('rules_edit') }) : '') + btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:plus', data: { add: '1' }, text: T('chk_rule_add'), title: T('rules_add_t') });
      const tried = cards ? `<section class="fbsec cmpscn" data-key="scn"><div class="cmponeh"><h4>${h ? T('cmp_h_rules') : P('cmp_tried', ones.length)}</h4>${ruleBtns}</div>${cards}</section>` : '';
      const unk = this._cmpUnknown(ones), what = this._cmpWhat(c, one, many);
      return head + this._cmpSaidHtml(c) + cutAt + this._cmpFarNote(c, worst) + still + (worst === 'cant' ? unk + what : what + unk) + none + tried + this._cmpFarHtml(c);
    },
    // (0.39.0b10) the function's rules saved from here: said here, and that the change itself wasn't. It goes with the next change to either
    _cmpRulesSaved(undo) {
      const c = this._cmp;
      if (!c || !this._cmpOn()) return false;
      c.said = { undo, of: this._cmpSaidOf() };
      this._cmpDraw();
      this._cmpFocus('.cmpsaid button');
      return true;
    },
    _cmpSaidOf() { const c = this._cmp, n = this._tuneNow(); return canon([n ? n.dirty.map((t) => [t.key, t.draft, !!t.gone]) : [], this._fnRules(c.label)]); },
    _cmpSaidHtml(c) {
      if (!c.said || c.said.of !== this._cmpSaidOf()) return '';
      return `<p class="cmpsaid" role="status" data-key="said">${sign('ok')}<span>${T('cmp_rules_saved', { fnName: esc(this._fnName(c.label)), name: esc(this._tuneNow().name) })}</span>${btn({ kind: 'text', act: 'cmp-unsay', text: T('undo') })}</p>`;
    },
    // (0.39.0b4) under the head, when another function's checks say worse than this one's: nobody saves on "still passes" without it
    _cmpFarNote(c, worst) {
      const fw = this._cmpFarWorst(c);
      if (!fw || !['broken', 'cant'].includes(fw) || CMP_ORDER.indexOf(fw) >= (worst ? CMP_ORDER.indexOf(worst) : 99)) return '';
      const names = c.far.list.filter((f) => (c.far.ones.get(f.label) || []).some((x) => x.covers && x.outcome === fw)).map((f) => this._fnName(f.label));
      return `<div class="cmpv v-${fw} cmpfnote" role="status" data-key="farnote"><ha-icon icon="${OUT[fw][2]}" aria-hidden="true"></ha-icon><div><p class="cmpvh"><b class="cmpw">${fw === 'broken' ? T('cmp_far_broken') : T('cmp_far_cant')}</b> ${esc(names.join(', '))}</p></div></div>`;
    },
    // what couldn't be known, of what, and until when
    _cmpUnknown(ones) {
      const by = new Map();
      ones.forEach((x) => x.unknown.forEach((u) => { const k = u.past ? `${u.past.why}|${u.id}` : u.id; if (!by.has(k)) by.set(k, { u, x, n: 0 }); by.get(k).n++; }));
      if (!by.size) return '';
      const li = [...by.values()].slice(0, 8).map(({ u, x }) => { const nm = `<b title="${esc(u.id)}">${esc(this._boxName(u.id))}</b>`; return `<li data-key="${esc(u.id)}">${u.past ? this._sbxPastSays(u.past) : u.first ? (u.never ? T('cmp_u_never', { name: nm }) : T('cmp_u_until', { name: nm, t: esc(this._cmpWhen(u.until, x)) }))
        // (0.39.0b10) a run that wasn't over: "What X was isn't known from 8:53 on" said that something was missing, where it was only waiting
        : u.going ? (x.history ? T('cmp_u_going_h', { name: nm, a: esc(this._cmpWhen(u.from, x)) }) : T('cmp_u_going', { name: nm, a: esc(this._cmpWhen(u.from, x)), check: esc(x.name) }))
        : u.from != null ? (u.until != null ? T('cmp_u_part', { name: nm, a: esc(this._cmpWhen(u.from, x)), b: esc(this._cmpWhen(u.until, x)) }) : T('cmp_u_from', { name: nm, a: esc(this._cmpWhen(u.from, x)) })) + (x.history ? '' : ` (${esc(x.name)})`)
          : x.history ? T('cmp_u_some', { name: nm }) : T('cmp_u_check', { name: nm, check: esc(x.name) })}</li>`; }).join('');
      return `<section class="fbsec cmpunk" data-key="unk"><h4>${T('cmp_h_unknown')}</h4><ul>${li}${by.size > 8 ? `<li>${esc(T('and_more', { n: by.size - 8 }))}</li>` : ''}</ul></section>`;
    },
    // what it does differently (0.39.0b10): the moments worth going to, for how long things were on, and the bars
    _cmpShown(one) {
      const order = one.first && one.first.kind === 'order' ? one.first.edited.map((x) => x.key) : [];
      return [...new Set(order.concat(one.diffs.map((x) => x.key)))].filter((k) => !k.includes(':') && this._hass.states[k]); },
    // for how long something was on in the two versions: [{ k, state, s, e }], those that differ
    _cmpOns(one) {
      return this._cmpShown(one).slice(0, SHOWN).map((k) => { const a = cmpActive(k); if (!a) return null; const of = ['saved', 'edited'].map((v) => cmpLane(one, v, k)), [s, e] = of.map((l) => cmpTimeIn(l, a, one.end)), sp = of.map((l) => cmpSpells(l, a, one.end)); return s === e ? null : { k, state: a[0], s, e, most: sp.map((x) => x.most), many: sp.some((x) => x.n > 1) }; }).filter(Boolean);
    },
    // (0.39.0b11) what happens differently, in a sentence or two, for wherever an answer says no more than that every check passes: for how
    // long something is on, and the first values it is done with; else only that it is different
    _cmpDiffSays(one) {
      if (one && one.first && one.first.kind === 'order') return this._cmpFirstSays(one);
      if (one && !one.first && one.rest && one.rest.length) return this._cmpRestSays(one);
      const v = one && one.saved ? cmpValued(one)[0] : null, vals = v ? cmpValued(one).filter((x) => x.key === v.key) : [];
      return [this._cmpLonger(one), v ? T('cmp_valued', { name: `<b>${esc(this._boxName(v.key))}</b>`, vals: this._cmpVals(v.key, vals) }) : ''].filter(Boolean).join(' ') || T('cmp_s_diff');
    },
    // (0.39.0b16) what the two don't share that isn't something done to the home (compare.js cmpPut, rest): asked for in another way, a run at
    // another time, something only the log has. x: which of them (the first that says the most: what was asked, before what followed from it)
    // (timed: false where the line stands beside its time already)
    _cmpRestSays(one, x, timed = true) {
      const l = one.rest || [], start = x ? '' : this._cmpStartSays(one);
      x = x || l.find((y) => y.kind === 'order' || y.kind === 'call') || (start ? null : l[0]);
      if (!x) return start;
      const nm = (k) => `<b title="${esc(k)}">${esc(this._boxName(k))}</b>`, cut = (s) => (s.length > 140 ? s.slice(0, 139) + '…' : s), val = (v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : String(v));
      const data = (d) => Object.entries(d || {}).map(([k, v]) => `${k}: ${val(v)}`).join(', '), names = (ids) => ids.filter((k) => !k.includes(':')).map((k) => this._boxName(k)).join(', ');
      if (x.kind === 'order') {
        const step = (r) => {
          if (r.kind === 'state') return nm(r.key) + ' → ' + esc(this._fmtState(r.key, r.what[0]) + (r.what[1] && Object.keys(r.what[1]).length ? ' (' + cut(data(r.what[1])) + ')' : ''));
          if (r.kind === 'call') return nm(r.key) + ' · ' + esc(cut([r.what[0], names(r.what[1]), data(r.what[2])].filter(Boolean).join(' · ')));
          return (r.key ? nm(r.key) + ' · ' : '') + esc(cut(val(r.what)));
        };
        const seq = (rows) => rows.slice(0, 2).map(step).join(' · ' + T('cmp_then') + ' · ') || T('cmp_nothing');
        return T('cmp_order', { t: timed ? `<span class="cmpt">${esc(this._cmpWhen(x.t, one))}</span>` : '', two: this._cmpTwo(seq(x.saved), seq(x.edited), one.sides) }).trim();
      }
      const words = { call: (r) => [names(r.what[1]), data(r.what[2])].filter(Boolean).join(' · ') || T('cmp_rest_bare'), run: (r) => (r.what[1] == null ? T('cmp_rest_ran', { how: r.what[0] || '' }) : T('cmp_rest_ran_till', { how: r.what[0] || '', t: this._cmpWhen(r.what[1], one) })), state: (r) => `→ ${this._fmtState(r.key, r.what[0])}${r.what[1] ? ' (' + data(r.what[1]) + ')' : ''}`, event: (r) => unhtml(this._cmpOther(r.e)), mqtt: (r) => unhtml(this._cmpOther(r.e)) }[x.kind];
      const side = (rows) => (rows.length ? esc(cut(rows.map(words).join('; '))) : T('cmp_nothing')), two = this._cmpTwo(side(x.saved), side(x.edited), one.sides), t = `<span class="cmpt">${esc(this._cmpWhen(x.t, one))}</span>`;
      if (x.kind !== 'call') return x.kind === 'run' ? T('cmp_rest_run', { who: nm(x.key), t, two }) : T('cmp_rest_other', { what: x.kind === 'state' ? nm(x.key) : esc(x.kind === 'mqtt' ? 'MQTT' : T('cmp_rest_event')), t, two });
      const dim = cmpDimWords(x.saved.concat(x.edited)), svc = `<code>${esc((x.saved[0] || x.edited[0]).what[0])}</code>`;
      return `${T('cmp_rest_call', { who: nm(x.key), svc, t, two })} ${dim ? T('cmp_rest_dim', { what: esc(dim) }) : l.every((y) => y.kind === 'call') ? T('cmp_rest_shown') : ''}`.trim();
    },
    // ... and a start that moved with nothing done differently for it ('' where none did)
    _cmpStartSays(one) {
      const s = one && one.saved ? cmpStart1(one) : null;
      if (!s) return '';
      const name = `<b>${esc(this._boxName(s.key))}</b>`, t = (x) => `<span class="cmpt">${esc(this._cmpWhen(x, one))}</span>`, a = s.saved, b = s.edited, stop = s.stopped.filter((x) => x != null).every(Boolean);
      if (a != null && b != null) return stop ? T('cmp_st_stop', { name, a: t(a), b: t(b) }) : T('cmp_st_same', { name, a: t(a), b: t(b) });
      return b != null ? (stop ? T('cmp_st_new_stop', { name, b: t(b) }) : T('cmp_st_new', { name, b: t(b) })) : stop ? T('cmp_st_gone_stop', { name, a: t(a) }) : T('cmp_st_gone', { name, a: t(a) });
    },
    // the first of them as a difference: "Den light is on 30 min longer." ('' where there is none)
    _cmpLonger(one) {
      const o = one && one.saved ? this._cmpOns(one)[0] : null;
      if (!o) return '';
      const name = `<b>${esc(this._boxName(o.k))}</b>`, state = esc(this._fmtState(o.k, o.state).toLowerCase()), ms = Math.abs(o.e - o.s), d = esc(this._cmpFor(ms, ms < 6e4));
      if (o.many) return o.e > o.s ? T('cmp_on_longer_all', { name, state, d }) : T('cmp_on_shorter_all', { name, state, d });
      return o.e > o.s ? T('cmp_on_longer', { name, state, d }) : T('cmp_on_shorter', { name, state, d });
    },
    // the moments: the first thing done differently, and where what is broken with the change breaks, each with the version it is of, its time and
    // the entry of that version's log it is (lid; null: a time and nothing that happened at it). One entry that is both is one moment
    // (0.39.0b16, an outside audit: two that only shared a time were one, so a message sent in the same second was told to break the rule)
    _cmpMoments(one) {
      const f = one.first, b = cmpBreak(one, 'edited', ['broken']) || cmpBreak(one, 'edited', ['already']), out = [];
      if (f) out.push({ at: 'first', t: f.t, says: this._cmpFirstSays(one), notes: [T('cmp_n_first')], word: T('cmp_k_first'), side: f.edited.length ? 'edited' : 'saved', lid: (f.edited[0] || f.saved[0]).lid });
      const order = (one.rest || []).find((x) => x.kind === 'order');
      if (order && (!b || b.t !== order.t)) out.push({ at: 'first', t: order.t, says: '', notes: [T('cmp_n_first')], word: T('cmp_k_first'), side: 'edited', lid: order.edited[0] && order.edited[0].e && order.edited[0].e.id });
      const lid = b && b.r.lid != null ? b.r.lid : null;
      if (b && f && f.kind !== 'order' && lid != null && f.edited.some((x) => x.lid === lid)) Object.assign(out[0], { notes: out[0].notes.concat(T('cmp_n_broken')), bad: true, word: T('cmp_k_bad'), lid });
      else if (b) out.push({ at: 'break', t: b.t, says: this._cmpBreakSays(one, 'edited', b), notes: [T('cmp_n_broken')], word: T('cmp_k_bad'), bad: true, side: 'edited', lid });
      return out.sort((x, y) => x.t - y.t);
    },
    // (0.39.0b13) the recorded changes that were taken for the automations' own, and why each: those that are worked out come first, and of
    // them those on their way to what was set. (0.39.0b16) The rest Home Assistant recorded as theirs
    _cmpTookFold(one) {
      const l = one.history.took || [];
      if (!l.length) return '';
      const val = (x, v) => (v == null ? T('cmp_val_none') : esc(String(this._subjVal(x.id, x.attr, x.attr ? attrStr(v) : v)))), li = l.slice().sort((a, b) => !!a.by - !!b.by || b.way - a.way || a.t - b.t).slice(0, TOOK);
      return fold({ key: 'took', title: esc(P('cmp_took_h', l.length)), body: `<p class="muted">${T('cmp_took_lead')}</p><ul class="cmptook">${li.map((x, i) => `<li data-key="${i}"><span class="cmpt">${esc(this._cmpWhen(x.t, one))}</span> <b title="${esc(x.id)}">${esc(this._subjName(x.id, x.attr))}</b>: ${val(x, x.v)}. ${x.by ? T('cmp_took_by', { who: esc(this._boxName(x.by)) }) + (x.way ? ' ' + T('cmp_took_set', { to: val(x, x.to) }) : '') : x.way ? T('cmp_took_way', { to: val(x, x.to) }) : x.late ? T('cmp_took_late', { d: esc(this._cmpFor(x.t - x.set.t)) }) : T('cmp_took_did')}</li>`).join('')}${l.length > li.length ? `<li>${esc(T('and_more', { n: l.length - li.length }))}</li>` : ''}</ul>` });
    },
    _cmpWhat(c, one, many) {
      const f = one.first, h = one.history;
      const cover = h ? evid(`${P('cmp_cover', h.n, { from: esc(this._cmpWhen(h.from, one)), to: esc(this._cmpWhen(h.to - (h.to % 6e4), one)) })}${h.told ? ' ' + P('cmp_cover_told', h.told) : ''}${h.own > h.told ? ' ' + (h.told ? P('cmp_cover_more', h.own - h.told) : P('cmp_cover_own', h.own)) : ''}${h.cut ? ' ' + T('cmp_cover_cut') : ''}${h.capped ? ' ' + T('sbx_hist_capped') : ''}${h.starts ? ' ' + P('past_starts', h.starts) : ''}`, { cls: 'cmpcover' }) + this._cmpTookFold(one) + this._sbxCovFold(h) : '';
      const head = `<h4 class="cmpwhat" tabindex="-1">${many ? T('cmp_h_what_in', { name: esc(one.name) }) : T('cmp_h_what')}</h4>`;
      if (!one.saved) return '';
      const ms = this._cmpMoments(one), li = ms.map((m) => { const t = this._cmpWhen(m.t, one); return `<li class="cmpm${m.bad ? ' bad' : ''}" data-key="m-${m.at}" data-t="${m.t}"><span class="cmpt">${esc(t)}</span><div class="cmpmw">${m.says}${m.says ? ' ' : ''}<span class="cmpmn">${m.notes.join('. ')}</span></div>${btn({ kind: 'text', act: 'cmp-show', data: { v: m.side, at: m.at }, text: T('cmp_show_b'), label: T('cmp_show_a', { t }), title: T('cmp_show_t') })}</li>`; }).join('');
      // (0.39.0b16) nothing done to the home differently: said as "the same" only where nothing at all differs (compare.js cmpPut, same), with what
      // does differ listed where something does, and as what can be told where the sandbox couldn't follow all of it
      const rest = (one.rest || []).slice().sort((p, q) => (q.kind === 'call') - (p.kind === 'call')), more = rest.length > SHOWN ? `<p class="muted">${esc(P('cmp_m_more', rest.length - SHOWN))}</p>` : '';
      const none = rest.length ? `<p class="cmpno">${rest.some((x) => x.kind === 'order') ? '' : T('cmp_no_diff_rest')}</p><ul class="cmpms cmprest">${rest.slice(0, SHOWN).map((x, i) => `<li class="cmpm" data-key="r-${i}"><div class="cmpmw">${this._cmpRestSays(one, x)}</div></li>`).join('')}</ul>${more}` : `<p class="cmpno">${one.same === true ? T('cmp_no_diff') : T('cmp_no_diff_cant')}</p>`;
      if (!f) return `<section class="fbsec cmpw1" data-key="what">${head}${li ? `<ul class="cmpms">${li}</ul>` : ''}${none}${!rest.length && this._cmpStartSays(one) ? `<p class="cmpst">${this._cmpStartSays(one)}</p>` : ''}${cover}</section>`;
      // (each value it is done with that is another, by name: the bars below are of states)
      const vs = cmpValued(one), vals = vs.slice(0, SHOWN).map((v) => `<p class="cmpon" data-key="val-${esc(v.key + v.attr)}"><b title="${esc(v.key)}">${esc(this._subjName(v.key, v.attr))}</b>: ${this._cmpTwo(...[v.saved, v.edited].map((x) => (x == null ? T('cmp_val_none') : esc(String(this._subjVal(v.key, v.attr, x))))), one.sides)}</p>`).join('') + (vs.length > SHOWN ? `<p class="muted">${esc(P('cmp_more_vals', vs.length - SHOWN))}</p>` : '');
      const ids = this._cmpShown(one), shown = ids.slice(0, SHOWN);
      const on = this._cmpOns(one).map((o) => { const near = Math.abs(o.s - o.e) < 6e4, say = (ms) => esc(this._cmpFor(ms, near)), name = `<b title="${esc(o.k)}">${esc(this._boxName(o.k))}</b>`, state = esc(this._fmtState(o.k, o.state).toLowerCase()), [m, w] = o.most.map(say); return `<p class="cmpon" data-key="on-${esc(o.k)}">${o.many ? T('cmp_on_many', { name, state, most: m === w ? m : `${m} → ${w}`, a: say(o.s), b: say(o.e) }) : T('cmp_on', { name, state, a: say(o.s), b: say(o.e) })}</p>`; }).join('');
      return `<section class="fbsec cmpw1" data-key="what">${head}<ul class="cmpms">${li}</ul>${on}${vals}${this._cmpChart(c, one, shown)}${ids.length > SHOWN ? `<p class="muted">${esc(P('cmp_more_ents', ids.length - SHOWN))}</p>` : ''}${cover}</section>`;
    },
    // (the names are whole here, their ids a tooltip away)
    _cmpNames(f, side) {
      if (!f[side].length) return T('cmp_nothing');
      const by = f.root ? `<span class="cmpby" title="${esc(f.root)}">${esc(this._boxName(f.root))}</span>` : '';
      return f[side].map((x) => {
        const what = x.e.kind === 'state' ? `<span class="cmpen" title="${esc(x.key)}">${esc(this._boxName(x.key))}</span>${esc(this._fmtChange(x.e))}` : this._cmpOther(x.e, x.key);
        return by ? T('cmp_did', { who: by, what }) : what;
      }).join('; ');
    },
    // bars: each entity that differs, as saved and with the change, over what else decides it, along one line of time
    _cmpChart(c, one, ids) {
      const win0 = cmpWindow(one), win = win0 && !c.whole ? win0 : { from: one.at, to: one.end }, tz = this._hass.config && this._hass.config.time_zone, long = one.end - one.at >= 25 * 36e5;
      const pct = (t) => ((t - win.from) / Math.max(1, win.to - win.from)) * 100, inWin = (t) => t >= win.from && t <= win.to;
      const bars = (k, side, bad) => {
        const lane = cmpLane(one, side, k), act = cmpActive(k);
        const b = cmpBars(lane, win, one.end).map((x) => {
          const kind = x.s == null || x.s === 'unknown' || x.s === 'unavailable' ? 'unk' : act ? (act.includes(x.s) ? 'on' : 'off') : 'val';
          return kind === 'off' ? '' : `<i class="cb cb-${kind}${x.cut.includes('l') ? ' cl' : ''}${x.cut.includes('r') ? ' cr' : ''}" style="left:${x.l.toFixed(3)}%;width:${x.w.toFixed(3)}%">${kind === 'val' ? `<span>${esc(this._fmtState(k, x.s))}</span>` : ''}</i>`;
        }).join('');
        return b + (bad || []).filter((x) => x.to >= win.from && x.at <= win.to).map((x) => `<i class="cb-bad" style="left:${pct(Math.max(x.at, win.from)).toFixed(3)}%;width:${(pct(Math.min(x.to, win.to)) - pct(Math.max(x.at, win.from))).toFixed(3)}%"></i>`).join('');
      };
      const bad = (k, side) => one.rows.filter((r) => isRule(r.x) && r.x.id === k && r[side] && r[side].at != null).map((r) => r[side]);
      const track = (inner) => `<div class="cmptr">${inner}</div>`, mark = one.first && inWin(one.first.t) ? `<i class="cmpmk" style="left:${pct(one.first.t).toFixed(3)}%"></i>` : '';
      // what else decides it: the other halves of the rules, then what happens in the scenario; the same in both versions
      const others = [...new Set([...one.rows.flatMap((r) => ruleEnts(r.x)), ...one.c.steps.filter((s) => s.op === 'set').map((s) => s.id)])].filter((k) => !ids.includes(k) && !k.includes(':')).slice(0, 3);
      const lanes = ids.map((k) => `<div class="cmplg" data-key="l-${esc(k)}"><div class="cmpln">${esc(this._boxName(k))}</div>${['saved', 'edited'].map((v) => `<div class="cmpla la-${v}"><span class="cmplb">${v === 'saved' ? T('cmp_saved') : T('cmp_edited')}</span>${track(mark + bars(k, v, bad(k, v)))}</div>`).join('')}</div>`).join('')
        + others.map((k) => `<div class="cmplg" data-key="l-${esc(k)}"><div class="cmpla la-both"><span class="cmplb cmpln">${esc(this._boxName(k))}</span>${track(mark + bars(k, 'edited'))}</div></div>`).join('');
      const ticks = cmpTicks(win, tz, this._compact ? 4 : 6).map((t) => { const p = tzParts(t, tz), l = long && !p.h && !p.mi ? dayText(t, { tz, weekday: true }) : timeText(t, { tz, secs: false }); const at = pct(t); return `<span class="${at < 6 ? 'tl' : at > 94 ? 'tr' : ''}" style="left:${at.toFixed(3)}%">${esc(l)}</span>`; }).join('');
      const broken = ids.some((k) => bad(k, 'saved').length || bad(k, 'edited').length);
      const zoom = win0 ? seg({ act: 'cmp-zoom', value: c.whole ? 'all' : 'near', label: T('cmp_zoom_a'), options: [['near', T('cmp_zoom_near')], ['all', T('cmp_zoom_all')]] }) : '';
      return `<div class="cmpchart" data-key="chart"><div class="cmpch0">${zoom}<span class="cmpkey" aria-hidden="true"><i class="cb-key"></i>${T('cmp_k_first')}${broken ? `<i class="cb-kbad"></i>${T('cmp_k_bad')}` : ''}</span></div><div class="cmplanes" role="img" aria-label="${esc(T('cmp_chart_a', { from: this._cmpWhen(win.from, one), to: this._cmpWhen(win.to, one) }))}">${lanes}<div class="cmpla cmpax"><span class="cmplb"></span><div class="cmptk">${ticks}</div></div></div></div>`;
    },

    /* ---------- a moment of it in the sandbox */
    // the scenario played in the sandbox up to the moment (the first difference, or where the rule breaks), on the edited version (or
    // the saved one): its clock stops there, with what happened then the last thing done. ← comes back to the comparison
    async _cmpShow(side, at) {
      const c = this._cmp, one = c && c.ones.find((x) => x.id === c.sel), ms = one ? this._cmpMoments(one) : [], m = ms.find((x) => x.at === at) || ms[0];
      if (!m) return;
      const extra = this._cmpOn() ? await this._tuneExtras(this._tuneNow().dirty) : c.extra;
      if (this._cmp !== c) return;
      if (!c.away) c.was = { view: Object.assign({}, this._view), sel: this._sel };
      c.away = true; c.extra = extra; c.shown = m.at;
      const log = one[m.side].log, top = (id) => { let e = log.find((x) => x.id === id); for (let i = 0; e && e.cause && i < 200; i++) { const up = log.find((x) => x.id === e.cause); if (!up) break; e = up; } return e; };
      const yours = (top(m.lid) || {}).by === 'you', until = m.t;
      await this._openSandbox({ check: one.c, extra: side === 'saved' ? extra.filter((x) => x.derived).map((x) => ({ id: x.id, derived: x.was })) : extra, tune: c.key, from: { word: T('cmp_back'), at: { fn: c.label, panel: 'compare', key: c.key } } });
      const g = this._sbx;
      if (!g || this._cmp !== c || !this._sbxOn()) return;
      g.cmp = { side, one, m, ms };
      // up to just before it, then it by itself: what is lit on the board and said is what happened then
      const before = [], then = [];
      let t = one.at;
      for (const s of one.c.steps) {
        if (then.length) { if (s.op === 'advance' || s.op === 'next' || !yours) break; then.push(s); continue; }
        if (s.op === 'advance' && t + s.ms >= until) { const ms0 = until - t; if (yours) { if (ms0) before.push({ op: 'advance', ms: ms0 }); t = until; continue; } if (ms0 > 1) before.push({ op: 'advance', ms: ms0 - 1 }); then.push({ op: 'advance', ms: Math.min(1, ms0) }); break; }
        if (yours && t >= until) { then.push(s); continue; }
        before.push(s);
        if (s.op === 'advance') t += s.ms;
      }
      const play = (list) => this._sbxDo((e) => this._sbxPlay(e, list));
      // (0.39.3: no answer to the first is said there, and the moment isn't gone to from somewhere else)
      const there = !before.length || await play(before);
      if (this._sbx !== g) return;
      if (there && then.length) await play(then);
      if (this._sbx !== g || !this._sbxOn()) return;
      g.cmp.there = true;
      this._renderSbx();
      this._cmpFocus('.sbcmp .cmpstm[aria-pressed="true"]');
    },
    // over the sandbox while it shows a comparison's moment (0.39.0b10): the way back in words, in which check, on which version, and
    // both moments; what happened at the one it is at
    _cmpStrip() {
      const box = this._$.drawer.querySelector('.sbcmp'), g = this._sbx, s = g && g.cmp && g.cmp.there ? g.cmp : null;
      if (!box) return;
      const now = s && g.eng ? g.eng.now : null, on = s && (s.m.t === now ? s.m : s.ms.find((m) => m.t === now));
      box.hidden = !s;
      this._put(box, !s ? '' : `<div class="cmpst0">${this._goBackWords()}${s.one.name ? `<span class="cmpstn">${T('cmp_in', { name: esc(s.one.name) })}</span>` : ''}</div>`
        + `<div class="cmpst1">${seg({ act: 'cmp-show', value: s.side, label: T('cmp_sbx_side'), data: { at: (on || s.m).at }, options: [['edited', T('cmp_edited')], ['saved', T('cmp_saved')]] })}</div>`
        + `<div class="cmpst2" role="group" aria-label="${T('cmp_sbx_at')}">${s.ms.map((m) => btn({ kind: 'secondary', act: 'cmp-show', cls: 'cmpstm' + (m.bad ? ' bad' : ''), data: { v: s.side, at: m.at }, pressed: m === on, html: `<span class="cmpt">${esc(this._cmpWhen(m.t, s.one))}</span> ${m.word}`, title: m.notes.join('. ') })).join('')}</div>`
        + `<p class="cmpst3">${on ? on.says : T('cmp_sbx_past')}</p>`);
    },
};
