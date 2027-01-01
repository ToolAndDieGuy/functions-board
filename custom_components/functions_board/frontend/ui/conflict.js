import { analyze, asBegun, startNew, startRest, btn, checkStart, conflictEnds, conflictGoal, conflictKey, conflictLevel, conflictMeant, conflictNear, conflictPast, conflictRecorded, conflictSig, dialog, dialogFoot, errText, esc, field, P, row, Sandbox, sbxDoStep, sbxSeek, sbxSeekOf, section, sourceEntity, T, tag, uid, unhtml, dateText, dayText } from '../lib/index.js';

const DAYS = 10;

export const conflictPart = {
    /* ======================================================================================================
       part: conflict: a conflict looked into. Reading the configs says only that two automations could pull one thing two ways
       (lib/health.js, listed by Problems and Home health); this says how sure that is: whether it can be made to happen in
       the sandbox (a search from the home as it is now, lib/sandbox/seek.js) and whether the logbook has it happening here. And
       a person can say it is meant, which every board then goes by
       (lib/boardsync.js: aside). It reads and simulates only. Owns _cfl, _cflAll,
       _cflGot, _cflAsked (PARTS):
         _cfl     the dialog open: { c, from: the row it was opened from, for the sandbox's ← }
         _cflAll  every conflict drawn somewhere, by its key, for its buttons
         _cflGot  what a look came to, by key and what it is about: { busy, hit, tried, off, cant, seen, unread, days }, and of the
                  one the sandbox made happen what a check of it starts from: { at, states, reads }
         _cflAsked what is meant has been asked for
       ====================================================================================================== */
    plug() {
      const of = (el) => this._cflAll.get(el.dataset.k);
      return {
        state: () => { this._cfl = null; this._cflAll = new Map(); this._cflGot = new Map(); this._cflAsked = false; },
        actions: {
          'cfl-open': (el) => { const c = of(el); if (c) this._cflOpen(c, this._goFromHere(el)); },
          'cfl-meant': (el) => { const c = of(el); if (c) { const n = this._cflOn() && this._$.modal.querySelector('input[name="cflnote"]'); this._ha.quiet(this._cflSay(c, true, n ? n.value : ''), 'it says so if it can\'t', null); } },
          'cfl-back': (el) => { const c = of(el); if (c) this._ha.quiet(this._cflSay(c, false), 'it says so if it can\'t', null); },
          'cfl-keep': (el) => { this._ha.quiet(this._cflKeep(el.dataset.who), 'it says so if it can\'t', null); },
          'cfl-show': () => { this._ha.quiet(this._cflShow(), 'the sandbox says what it couldn\'t do', null); },
        },
      };
    },
    _cflNote(c) { const k = conflictKey(c); this._cflAll.set(k, c); return k; },
    // what was said of it, or null. (Not read yet: asked for, and what shows it is told)
    _cflMeant(c) {
      if (!this._sync.aside && !this._cflAsked) {
        this._cflAsked = true;
        if (this._storeMode === 'shared') this._ha.quiet(this._sync.asideRead().then(() => this._asideHeard()), 'until it is read, what is meant shows like any other', null);
      }
      return conflictMeant(c, this._sync.aside, this._cflId());
    },
    // (0.39.0b4) what the registry knows an entity by, for the mark of what was said (lib/conflict.js)
    _cflId() { return (e) => (this._entMap.get(e) || {}).id || null; },
    _cflMeantText(r) { return (r.at ? T('cfl_meant_since', { d: dayText(r.at, { year: true }) }) : T('cfl_meant_w')) + (r.note ? `: ${r.note}` : ''); },
    // something set aside, or brought back: everything that lists such things
    _asideHeard() {
      const label = this._data && this._data.ui.current;
      if (this._model && label) this._applyCheckProblems(label);
      this._hhTrueTheirs();
      // (0.39.0b9) Home too: its numbers are of what is left, on whichever board something was set aside
      if (this._page) this._pageRefresh();
      this._cflDraw();
    },
    // its buttons in a list: look into it, and (listed) it is meant or (set aside) take that back
    _cflActs(c) {
      const k = this._cflNote(c), what = unhtml(this._conflictText(c)), has = this._storeMode === 'shared';
      const second = !has ? [] : this._cflMeant(c) ? [btn({ kind: 'text', act: 'cfl-back', icon: 'mdi:undo-variant', text: T('cfl_back'), data: { k }, label: T('cfl_back_a', { what }) })]
        : [btn({ kind: 'text', act: 'cfl-meant', icon: 'mdi:check-decagram-outline', text: T('cfl_meant'), data: { k }, title: T('cfl_meant_t'), label: T('cfl_meant_a', { what }) })];
      return [btn({ kind: 'text', act: 'cfl-open', icon: 'mdi:magnify-expand', text: T('cfl_look'), data: { k }, label: T('cfl_look_a', { what }) }), ...second];
    },
    // how sure it is, once looked into
    _cflTag(c) { const r = this._cflRes(c); return r && !r.busy ? this._cflLevel(r) : ''; },
    _cflLevel(r) { const l = conflictLevel(r); return l === 'seen' ? tag(T('cfl_l_seen'), 'red') : l === 'sandbox' ? tag(T('cfl_l_sandbox'), 'amber') : tag(T('cfl_l_maybe'), 'neutral'); },
    _cflRes(c) { return this._cflGot.get(conflictKey(c) + conflictSig(c) + (this._cfgGen || 0)) || null; },
    async _cflSay(c, on, note = '') {
      const nm = this._nameOf(c.entity);
      try { await this._sync.asidePut(conflictKey(c), on ? { level: 'meant', sig: conflictSig(c, this._cflId()), note } : null); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
      this._asideHeard();
      this._toast(on ? T('cfl_meant_done', { name: nm }) : T('cfl_back_done', { name: nm }), [{ text: T('undo'), fn: () => { this._ha.quiet(this._cflSay(c, !on, note), 'it says so if it can\'t', null); } }]);
    },

    /* ---------- looking */
    // both looks, at once; kept until a config changes. again: () whenever one has something to show
    async _cflLook(c, again = () => {}) {
      const k = conflictKey(c) + conflictSig(c) + (this._cfgGen || 0), have = this._cflGot.get(k);
      if (have) return have.p;
      const r = { busy: 2, days: DAYS };
      this._cflGot.set(k, r);
      const one = (p, fail) => p.catch((e) => { r[fail] = errText(e); }).then(() => { r.busy--; again(); });
      r.p = Promise.all([one(this._cflTry(c, r), 'cant'), one(this._cflPast(c, r), 'unread')]).then(() => r);
      return r.p;
    },
    // the two of them alone (with the scripts they call), from the home as it is now, both turned on
    async _cflTry(c, r) {
      const ids = [c.a.who, c.b.who], known = (x) => this._known(x);
      for (let i = 0; i < ids.length && i < 30; i++) {
        const cfg = await this._fetchConfig(ids[i]);
        if (cfg) analyze(cfg, ids[i].startsWith('script.'), known).refs.forEach((x) => { if (x.role !== 'trigger' && /^script\./.test(x.ref) && this._hass.states[x.ref] && !ids.includes(x.ref)) ids.push(x.ref); });
      }
      const run = await this._checksWith(null, [{ items: ids, start: {}, expect: [{ id: c.entity }] }]), items = run.items[0], cfgs = items.map((x) => x.cfg), o = await run.of(items);
      r.off = [c.a.who, c.b.who].filter((k) => (this._hass.states[k] || {}).state === 'off');
      const now = Date.now(), { states } = startRest(o.states, items.map((x) => x.id), now);
      r.off.forEach((k) => { states[k] = asBegun(k, startNew(states[k], 'on'), now); });
      const o2 = Object.assign({}, o, { states, now, given: false, brief: true, onLog: null, onPause: null, ask: () => Promise.resolve(false) }), mk = () => new Sandbox(o2);
      // (0.39.0b3) the conflict is the two doing it from what they share. Told close together from starts they don't share is
      // kept apart, as the lead it is: the first such run met on the way
      let near = null;
      const nearOf = conflictNear(c), onRun = (x) => { if (!near && !x.hit) { const n = nearOf(x.eng); if (n) near = { hit: n, steps: x.steps.slice() }; } };
      const got = await sbxSeek(mk, conflictGoal(c), Object.assign({ max: 400, budget: 5000, breathe: (ms = 0) => this._clock.sleep(ms), onRun }, sbxSeekOf(cfgs, o.tz)));
      r.tried = got.tried;
      if (got.found) {
        r.hit = got.found.hit; r.steps = got.found.steps; r.extra = items;
        // (played once more: what it goes by, for a check of it)
        const eng = mk();
        await eng.start();
        for (const s of r.steps) await sbxDoStep(eng, s);
        await eng.settle();
        Object.assign(r, { at: now, states, reads: eng.hangsOn });
      } else if (near) r.near = near;
    },
    // (0.39.0) made to happen by Explore, in the whole function: what its own look goes by too, when that one found nothing
    async _cflFound(c, found, tried) {
      const r = await this._cflLook(c);
      if (r.hit) return;
      Object.assign(r, { hit: found.hit, steps: found.steps, extra: [], off: r.off || [], tried: (r.tried || 0) + (tried || 0) });
      delete r.cant;
      this._asideHeard();
    },
    async _cflPast(c, r) {
      if (!conflictRecorded(c)) { r.nohist = true; return; }
      // (its own rows, and the two automations': those say when each was set off and by what)
      const to = Date.now(), rows = await this._ws({ type: 'logbook/get_events', start_time: new Date(to - DAYS * 864e5).toISOString(), end_time: new Date(to).toISOString(), entity_ids: [c.entity, c.a.who, c.b.who] });
      r.rows = (rows || []).filter((x) => x && x.entity_id === c.entity).length;
      const past = conflictPast(c, rows, this._hass.config && this._hass.config.time_zone);
      r.seen = past.seen; r.nearSeen = past.near;
    },

    /* ---------- the dialog */
    _cflOpen(c, from = null) {
      this._cflNote(c);
      this._cfl = { c, from };
      this._cflDraw(true);
      const x = this._$.modal.querySelector('[data-act="modal-cancel"]'); if (x) x.focus();
      this._ha.quiet(this._cflLook(c, () => this._cflDraw()), 'the dialog says what couldn\'t be looked at', null);
    },
    _cflOn() { return !!this._cfl && !this._$.modal.hidden && !!this._$.modal.querySelector('.cfldlg'); },
    _cflDraw(first) {
      if (!first && !this._cflOn()) return;
      const c = this._cfl.c, k = conflictKey(c), r = this._cflRes(c) || { busy: 2, days: DAYS }, meant = this._cflMeant(c), m = this._$.modal;
      const nm = (x) => esc(this._boxName(x)), does = (x) => (c.how === 'values' ? T('conf_sets', { v: esc(this._fmtState(c.entity, x.value)) }) : esc(this._svcWord(x.svc))), of = (who) => (who === c.a.who ? c.a : c.b), gap = (ms) => esc(this._cmpFor(ms));
      const when = (t) => esc(dateText(t));
      const icon = (i, cls = '') => `<ha-icon icon="${i}" class="${cls}" aria-hidden="true"></ha-icon>`, wait = icon('mdi:progress-clock', 'muted');
      // (0.39.0b11) the two commands on a line each: when, who, what, and what set it off
      const two = (t0, ms, l) => `<span class="cfltwo">${l.map(([who, what, by], i) => `<span class="cflone"><span class="cflt">${i ? (ms >= 1000 ? T('cfl_later', { gap: gap(ms) }) : T('cfl_same_t')) : t0}</span><span><b title="${esc(who)}">${nm(who)}</b> ${what}${by ? ` <span class="muted">${T('cfl_by', { by: esc(by) })}</span>` : ''}</span></span>`).join('')}</span>`;
      const pair = (x, y) => two(esc(this._cmpWhen(x.t)), y.t - x.t, [x, y].map((z) => [z.who, does(of(z.who)), z.trig ? this._causeText(z.trig.key, z.trig.to) : '']));
      const trying = r.tried == null && !r.cant, looking = !r.seen && !r.unread && !r.nohist;
      const stepsOf = (steps) => steps.filter((s, i, all) => s.op !== 'advance' || i < all.length - 1).map((s) => this._chkStepText(s)).join(' → ');
      const sand = trying ? { lead: wait, title: T('cfl_s_run') }
        : r.cant ? { lead: icon('mdi:help-circle-outline'), title: T('cfl_s_cant'), sub: esc(r.cant) }
          : r.hit ? { lead: icon('mdi:flask'), title: T('cfl_s_hit'), sub: `<span class="cflsteps">${stepsOf(r.steps)}</span><span>${pair(r.hit.first, r.hit.then)} ${r.hit.left != null ? T('cfl_left', { name: nm(c.entity), state: esc(this._fmtState(c.entity, r.hit.left).toLowerCase()) }) : ''} ${r.hit.same === false ? T('cfl_two_occ') : ''}</span>`, actions: this._cflWhere() ? [btn({ act: 'cfl-show', icon: 'mdi:flask-outline', text: T('cfl_show') })] : [] }
            // (not from what they share, but told close together on the way: said as that, with what it took)
            : r.near ? { lead: icon('mdi:flask-empty-outline'), title: T('cfl_s_none'), sub: `<span>${P('cfl_s_none_n', r.tried)}</span><span class="cflnear"><b>${T('cfl_near')}</b> ${T('cfl_s_near')}</span><span class="cflsteps">${stepsOf(r.near.steps)}</span><span>${pair(r.near.hit.first, r.near.hit.then)}</span>` }
              : { lead: icon('mdi:flask-empty-outline'), title: T('cfl_s_none'), sub: P('cfl_s_none_n', r.tried) };
      if (sand.sub && !trying && r.off && r.off.length) sand.sub += ` <span>${T('cfl_s_off', { name: r.off.map(nm).join(', ') })}</span>`;
      const last = r.seen && r.seen[0], lastNear = r.nearSeen && r.nearSeen[0], said = (src) => { const e = sourceEntity(src); return e ? this._nameOf(e) : src || ''; };
      const lastOf = (x) => two(when(x.t), x.gap, [x.first, x.then].map((z) => [z.who, T('cfl_set', { state: esc(String(this._fmtState(c.entity, z.state)).toLowerCase()) }), said(z.by)]));
      const past = looking ? { lead: wait, title: T('cfl_h_run') }
        : r.unread ? { lead: icon('mdi:help-circle-outline'), title: T('cfl_h_unread'), sub: esc(r.unread) }
          : r.nohist ? { lead: icon('mdi:help-circle-outline'), title: T('cfl_h_cant'), sub: T('cfl_h_cant_t') }
            : last ? { lead: icon('mdi:history'), title: P('cfl_h_seen', r.seen.length, { d: r.days }), sub: T('cfl_h_last_h') + lastOf(last) }
              : { lead: icon('mdi:history'), title: T('cfl_h_none', { d: r.days }), sub: (r.rows ? P('cfl_h_none_n', r.rows, { name: nm(c.entity) }) : T('cfl_h_none_0', { name: nm(c.entity) }))
                // (one right after the other, from starts they don't share or that the logbook doesn't tell: said as that)
                + (lastNear ? ` <span class="cflnear"><b>${T('cfl_near')}</b> ${P('cfl_h_near', r.nearSeen.length, { d: r.days })} ${T('cfl_h_last_h')}${lastOf(lastNear)}</span>` : '') };
      const level = conflictLevel(r), done = !trying && !looking;
      const say = `<p class="cflsay" role="status">${done || level !== 'maybe' ? this._cflLevel(r) + ' ' + (level === 'seen' ? T('cfl_v_seen') : level === 'sandbox' ? T('cfl_v_sandbox') : r.near || lastNear ? T('cfl_v_near') : T('cfl_v_maybe')) : T('cfl_v_run')}</p>`;
      // (0.39.0b11) which of the two is to win, kept as a check of the scenario it was made to happen by
      const ends = r.hit && r.reads && !(r.off || []).length && this._cflWhere() ? conflictEnds(c, r.hit) : [], kept = r.kept && this._checksOf(r.kept.label).some((x) => x.id === r.kept.id);
      const win = !ends.length ? '' : section({ key: 'win', title: T('cfl_h_win'), body: kept ? `<p>${icon('mdi:clipboard-check-outline')} ${esc(T('cfl_win_kept', { who: this._boxName(r.kept.who) }))}</p>`
        : `<p class="muted">${esc(T('cfl_win_lead', { fnName: this._fnName(this._cflWhere()) }))}</p><div class="cflwin">${ends.map((e) => btn({ act: 'cfl-keep', icon: 'mdi:clipboard-check-outline', text: T('cfl_win_b', { who: this._boxName(e.who), state: String(this._subjVal(c.entity, e.x.attr, e.x.state)).toLowerCase() }), data: { who: e.who } })).join('')}</div>` });
      const auto = (x) => row({ key: 'au-' + x.who, title: `<b title="${esc(x.who)}">${nm(x.who)}</b>`, sub: does(x), actions: [btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('edit_2'), data: { key: x.who }, label: T('prob_edit', { name: this._boxName(x.who) }) })] });
      this._put(m, dialog({ help: 'home-health#conflicts', cls: 'cfldlg', icon: 'mdi:call-split', title: T('cfl_title', { name: nm(c.entity) }), wide: true,
        body: say
          + section({ key: 'why', title: T('cfl_h_why'), body: row({ key: 'sh', lead: icon('mdi:source-branch'), title: T('cfl_shared'), sub: T('cfl_shared_t', { cause: esc(this._causesText(c)) }) }) + row(Object.assign({ key: 'sa' }, sand)) + row(Object.assign({ key: 'hi' }, past)) })
          + section({ key: 'two', title: T('cfl_h_two', { name: nm(c.entity) }), body: auto(c.a) + auto(c.b) })
          + win
          + (this._storeMode !== 'shared' ? '' : section({ key: 'meant', title: T('cfl_h_meant'), body: meant ? `<p>${icon('mdi:check-decagram')} ${esc(this._cflMeantText(meant))}</p>${btn({ act: 'cfl-back', icon: 'mdi:undo-variant', text: T('cfl_back'), data: { k } })}`
            : `<p class="muted">${T('cfl_meant_lead')}</p>${field({ label: T('cfl_note'), control: '<input name="cflnote" maxlength="200" autocomplete="off">' })}${btn({ act: 'cfl-meant', icon: 'mdi:check-decagram-outline', text: T('cfl_meant_btn'), data: { k } })}` })),
        foot: dialogFoot({ cancel: 'close' }) }));
      m.hidden = false;
    },
    // a function one of the two is in, to show it there: the open one first
    _cflWhere() {
      const c = this._cfl && this._cfl.c, fset = new Set(this._data.functions), cur = this._data.ui.current;
      if (!c) return null;
      const fns = [c.a.who, c.b.who].flatMap((k) => ((this._entMap.get(k) || {}).labels || []).filter((l) => fset.has(l)));
      return fns.includes(cur) && !this._page ? cur : fns[0] || null;
    },
    // the scenario found, kept as a check of the function with the ending wanted: it fails until that one wins, and says so when it stops
    async _cflKeep(who) {
      const c = this._cfl && this._cfl.c, r = c && this._cflRes(c), label = this._cflWhere(), end = r && r.hit && r.reads && conflictEnds(c, r.hit).find((x) => x.who === who);
      if (!end || !label) return;
      const id = uid(), name = T('cfl_check_name', { name: this._boxName(c.entity), who: this._boxName(who) }).slice(0, 160);
      const ck = this._checkMade({ id, name, at: r.at, start: checkStart(r.states, { at: r.at, need: r.reads.concat(c.entity) }).start, items: r.extra.map((x) => x.id), steps: r.steps, answers: [], expect: [end.x] }, (w) => this._toast(w));
      if (!ck) return;
      // (that the other one wins is what it is kept for: only that it can't be told is a reason not to)
      const heard = await this._checkHeard(label, ck);
      if (heard.cant) { this._toast(T('chk_not_kept', { name, why: heard.cant })); return; }
      const out = await this._boardChange([{ op: 'check', label, id, on: null, to: ck }], { label, text: T('chk_u_save', { name }) });
      if (!out.ok) { this._toast(out.said); return; }
      r.kept = { label, id, who };
      this._toast(P('sbx_ex_kept_n', 1), [{ text: T('sbx_ex_kept_see'), fn: () => this._go({ fn: label, panel: 'checks', item: id }) }, { text: T('undo'), fn: this._undoLast() }]);
      this._cflDraw();
    },
    // the scenario found, played on the board
    async _cflShow() {
      const c = this._cfl && this._cfl.c, from = this._cfl && this._cfl.from, r = c && this._cflRes(c), label = this._cflWhere();
      if (!r || !r.steps || !label) return;
      this._closeModal();
      if (this._page || !this._model || this._model.label !== label) await this._open(label);
      if (!this._model || this._model.label !== label) return;
      if (this._sbxOn()) this._closeDrawer();
      const on = r.off.map((k) => ({ id: k, state: asBegun(k, startNew(this._hass.states[k], 'on'), Date.now()) }));
      await this._openSandbox({ live: true, from, extra: r.extra.map((x) => Object.assign({}, x, on.find((y) => y.id === x.id) || {})) });
      const g = this._sbx;
      if (!g || !this._sbxOn()) return;
      await this._sbxDo(async (e) => { for (const s of r.steps) { this._sbxRec(s); await sbxDoStep(e, s); } });
    },
};
