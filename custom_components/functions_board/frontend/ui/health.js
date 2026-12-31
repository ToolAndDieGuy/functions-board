import { P, T, ENTITY_RE, HEALTH_ADDR, healthOrder, healthTabOf, foundDismissed, foundKey, lastFailed, setFound, TRUE_WEEK, VIA_TEMPLATE, ago, lastOnFrom, notTrue, templateTriggers, tplSig, ORPHAN_DOMAINS, btn, conflictKey, unhtml, healthCounts, healthMissed, page, tabs, errText, esc, findConfigIssues, findConflicts, attrRefs, attrSeen, findAttrIssues, findGoneReads, goneOnce, probKey, findLogicIssues, findOrphans, findProblems, findRunIssues, findUnusedBlueprints, evid, canReplace, fold, inputsOnly, looked, result, row, section, sign, tplFields, tplPlace, tplTraps, ended } from '../lib/index.js';

// (0.34.0) the template traps Home health lists across the home: what stops a template or makes it wrong (not the notes,
// and not a missing default, which Template Studio says where you're writing one)
const HH_TRAPS = new Set(['text_vs_number', 'text_eq_number', 'text_math', 'unknown', 'limited', 'not_a_list', 'immutable', 'states_dot', 'no_entity', 'attr_math', 'map_default']);
// how many templates are read at once, and at most
const TPL_AT_ONCE = 6, TPL_MAX = 1500;
// (0.35.0) the attributes read: the recorder's last ten days (its default keep), a few entities at a time
const ATTR_DAYS = 10, ATTR_AT_ONCE = 25, ATTR_MAX = 1000;

// (0.37.0) templates not true in a while: the recorder's last week for the sensors, a few at a time; kept half an hour
const TRUE_AT_ONCE = 50, TRUE_LOG_AT_ONCE = 20, TRUE_KEEP_MS = 1800000;
// how long a look at the whole home stands for Home, and how soon after it another is made when something it is of changed
const LOOK_KEEP_MS = 600000, LOOK_AGAIN_MS = 60000;
// (0.39.0b11) how long Edit waits before it asks for one: Home Assistant answers a save first and then sets what was saved up again,
// and until it has, its config is the old one or not there
const LOOK_SETTLE_MS = 1500;

export const healthPart = {
    /* ======================================================================================================
       part: health: Home health (0.25.0), from the list's Tools: what's worth a look across the whole home, where
       Problems shows one function. Check every function (each function's saved checks replayed in the one sandbox,
       one after another, with progress and Cancel), then what the uses engine and the health checks find
       (lib/uses.js, lib/health.js): conflicts between automations, helpers nothing uses, configuration (couldn't load,
       no id, the same name, broken references outside any function) and runs (from the traces Home Assistant keeps).
       Read only: every action opens Home Assistant's own page or the function. Nothing here says something is safe
       to remove.
       Owns _hh (PARTS), the page: { busy, err, res, run: { i, n, label, stop, end, cancelled } }. The newest look at the whole home
       (the page's, or the light one Home asks for) is the store's answer "home" (0.39.0b9): Home counts from it each time it is
       drawn, without what was set aside meanwhile, and says when it was read (it was stamped with the time it was drawn). What it
       couldn't read is said where it matters (healthMissed), and a section that couldn't look isn't one with nothing in it.
       0.34.0: what can't work as written (a trigger id no
       trigger has, an action handed another kind of entity, a state an entity is never in: findLogicIssues), every
       template's traps (Template Studio's own, parsed by Home Assistant), what reads something that's gone (groups,
       scenes, helpers' sources, dashboards: findGoneReads) and blueprints nothing uses.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'hh-open': () => { this._hhOpen(); },
          'hh-tab': (el) => { const v = el.dataset.v; if (this._hh) this._hh.went = null; this._showPage({ page: 'health', parts: [HEALTH_ADDR[v] || v] }, { replace: true }); },
          'home-look': (el) => { this._hhOpen(el.dataset.v); },
          'home-run': () => { this._hhOpen(); this._hhRun(); },
          'hh-run': () => { this._hhRun(); },
          'hh-run-stop': () => { this._hhRunStop(); },
          'hh-edit': (el) => { this._hhEdit(el, false); },
          'hh-traces': (el) => { this._hhEdit(el, true); },
          'hh-settings': (el) => { this._hhSettings(el.dataset.key); },
          'hh-explain': (el) => { this._hhExplain(el.dataset.i); },
          'tt-explain': (el) => { this._hhTrueExplain(el.dataset.k); },
          'tt-dismiss': (el) => this._hhTrueDismiss(el.dataset.k, false),
          'tt-back': (el) => this._hhTrueDismiss(el.dataset.k, true),
          'hh-dash': (el) => { this._hhDash(el.dataset.path); },
          'hh-bps': () => { this._hhBlueprints(); },
          'hh-more': (el) => { this._hhMoreMenu(el); },
          'hh-dis': (el) => this._hhDismiss(el.dataset.k, false),
          'hh-undis': (el) => this._hhDismiss(el.dataset.k, true),
        },
        pages: { health: { draw: () => this._hhPage(), title: () => ({ icon: 'mdi:heart-pulse', text: T('hh_title') }), left: () => this._hhClosed() } },
      };
    },
    // (0.37.0) Home health is a page (/-/health, a section as its next part): opening it goes there
    // (asked for again while it shows, it looks again: what closing and opening the dialog did)
    _hhOpen(tab) { if (this._page && this._page.page === 'health') this._hhClosed(); this._showPage({ page: 'health', parts: HEALTH_ADDR[tab] ? [HEALTH_ADDR[tab]] : [] }); },
    // the page drawn: a look starts when it's shown, and is kept while it shows (a tab is only what's in sight)
    // (0.39.0b10) come back to from what a row led to: the list as it was read, at once, at that row; and looked at again behind it only
    // when something it is of has changed since. It began anew, at its top, for each row of a list somebody works through
    _hhPage() {
      if (this._hh) { this._hhDraw(); return; }
      const was = this._goReturn('health') && this._store.answer('home');
      const r = this._hh = { busy: true, err: '', res: was ? was.value : null, was: was ? was.value : null, run: null };
      if (was && r.res.tpl && r.res.attr && !this._store.movedOn('home')) { r.busy = false; this._hhDraw(); return; }
      this._hhDraw();
      const look = async () => {
        try { await this._hhLoad(r); } catch (e) { if (this._hh === r) r.err = errText(e); }
        if (this._hh !== r) return;
        r.busy = false;
        this._hhDraw();
      };
      this._ha.quiet(look(), 'a failed look is said on the page', null);
    },
    _hhClosed() {
      if (this._hh && this._hh.run) this._hh.run.stop = true;
      this._hh = null;
    },
    // the section the address names, or null (the first with something to say is in sight then)
    _hhTab() { return this._page && this._page.page === 'health' && this._page.parts[0] === 'clear' ? 'clear' : healthTabOf(this._page && this._page.page === 'health' && this._page.parts[0]); },
    // (0.37.0) what Home says of the whole home, from the newest look this session (the page's own, or a light one made for Home:
    // no template traps, no attributes): { at: when it was read, n: healthCounts, missed: healthMissed, full }; null until there
    // is one. Counted now, so what somebody set aside or parked since is in it
    _hhSummary() {
      const a = this._store.answer('home');
      if (!a) return null;
      const res = this._hhNow(a.value);
      return { at: a.read, n: healthCounts(res), missed: healthMissed(res), full: !!(res.tpl && res.attr) };
    },
    // a look's lists as they are to be shown now: without what was set aside, with what is parked and what is not as usual now
    _hhNow(res) {
      res.parked = this._parkedKnown() || res.parked || null;
      res.early = this._earlyList();
      this._hhMeant(res);
      return res;
    },
    // a look asked for by Home, once it is due (0.39.0b11: or by Edit, for who else goes by a setting: drawn again with it then)
    _hhPrime(edit) {
      if (edit) this._hhForEdit = true;
      if (this._hhSumBusy || this._hhSumDue()) return;
      this._hhSumBusy = true;
      const look = async () => {
        try {
          const r = { res: null }, was = (this._store.answer('home') || {}).value, gen = this._cfgGen || 0;
          await this._hhLoad(r, { light: true });
          if (!r.res) return;
          // (0.39.0b8) what the page read slowly (templates, attributes) holds as long as no config was saved since
          if (was && was.tpl && was.attr && was.gen === gen && gen === (this._cfgGen || 0)) Object.assign(r.res, { tpl: was.tpl, attr: was.attr });
        } finally { this._hhSumBusy = false; }
        this._pageRefresh();
        if (this._hhForEdit) { this._hhForEdit = false; this._tuneDraw(); }
      };
      this._ha.soft(look(), 'Home\'s look at the whole home', null);
    },
    // how long until Home is to have another (0: now): ten minutes after the last was read, or a minute when something it is of
    // changed since (a config saved, the registry)
    _hhSumDue() {
      const a = this._store.answer('home');
      return a ? Math.max(0, a.read + (this._store.movedOn('home') ? LOOK_AGAIN_MS : LOOK_KEEP_MS) - Date.now()) : 0;
    },
    // the automations and scripts that go by a setting, as the last look at the home has it ([] for one only one goes by). With none
    // yet, or one from before a change, a look is asked for: when one is due, and never at the moment of a save
    _hhReaders(eid) {
      const a = this._store.answer('home');
      if (!a || this._store.movedOn('home')) this._clock.after('hhedit', Math.max(LOOK_SETTLE_MS, this._hhSumDue()), () => { if (!this._dw.is('tune')) return; if (this._hhSumDue()) this._tuneDraw(); else this._hhPrime(true); });
      return (a && a.value && a.value.readers && a.value.readers[eid]) || [];
    },
    // of these automations, those whose last run failed (none known before the first look)
    _hhFailed(ids) { const a = this._store.answer('home'), bad = new Set(a ? lastFailed(a.value) : []); return ids.filter((id) => bad.has(id)); },
    // ---- every function's saved checks as they stand (0.39.0b9: from what each came to when it was last run, on whichever board, kept
    // by the integration. It was this person's own last run of them all, whatever had changed since)
    _hhStands() { return this._data.functions.map((l) => Object.assign({ label: l }, this._checkStand(l))).filter((x) => x.n); },
    // ... in a sentence, for the page and for Home ('' with no checks, or none run yet)
    _hhRunLine() {
      const all = this._hhStands(), ran = all.filter((x) => x.at), many = (k) => all.filter((x) => x[k]).length, old = all.reduce((n, x) => n + x.old, 0);
      if (!ran.length) return '';
      const say = many('failed') ? P('hh_run_failed_n', many('failed')) : many('unsure') ? P('hh_run_unsure_fns', many('unsure')) : old ? T('hh_run_rest_ok') : T('hh_run_all_ok');
      return `${T('hh_run_last', { when: esc(this._snapWhen(Math.min(...ran.map((x) => x.at)) / 1000)) })} ${say}${old ? ' ' + P('hh_run_old_n', old) : ''}`;
    },
    async _hhLoad(r, o = {}) {
      const job = this._store.begin('home', ['cfg:', 'reg']);
      // (0.37.0) o.light: the look Home asks for, with no page: the same reads, without the slow ones
      const live = o.light ? () => true : () => this._hh === r;
      const read = await this._usesRead({ dash: true, live });
      if (!read || !live()) return;
      const states = this._hass.states;
      // (0.37.1b2) what is looked over for problems is what can run: an automation or script turned off in the
      // registry is read only so that what it uses counts as used (a helper only it names isn't "nothing uses"; a
      // blueprint only it uses isn't unused). Looked over too, each one was "has no id", and its conflicts, broken
      // references and template traps were listed
      const runs0 = read.logic.filter((x) => !x.dormant);
      const conflicts = findConflicts(runs0, (x) => this._reached(x));
      // (0.39.0b11) who goes by each number and time kept in a helper: said beside it where Edit changes one live (_hhReaders)
      const readers = Object.fromEntries(Object.keys(states).filter((k) => /^input_number\.|^input_datetime\./.test(k)).map((k) => [k, read.uses.of(k, ['logic']).map((u) => u.who)]).filter(([, l]) => l.length > 1));
      const helpers = Object.keys(states).filter((k) => ORPHAN_DOMAINS.has(k.split('.')[0]) && !(states[k].attributes && states[k].attributes.restored));
      // (0.36.4, B08) a helper is called unused only when everything that could use it was read
      const orphans = read.looked.complete ? findOrphans(helpers, read.uses) : [];
      const config = findConfigIssues(runs0.map((x) => {
        const st = states[x.id] || {};
        return { id: x.id, name: this._nameOf(x.id), state: st.state, hasId: x.id.startsWith('script.') || !!(st.attributes && st.attributes.id) };
      }));
      // broken references in automations and scripts that aren't in any function (those in one are its Problems)
      const loose = runs0.filter((x) => !this._hhFns(x.id).length && x.cfg && (states[x.id] || {}).state !== 'unavailable');
      const broken = findProblems(loose.map((x) => ({ key: x.id, refs: x.refs })), [], this._probCtx(null)).filter((p) => p.sev === 'error');
      // (0.39.0b11) ... and what any of them names that is gone: one row with whatever else does (goneOnce)
      const missing = findProblems(runs0.filter((x) => x.cfg && (states[x.id] || {}).state !== 'unavailable').map((x) => ({ key: x.id, refs: x.refs })), [], this._probCtx(null));
      const traces = await this._ws({ type: 'trace/list', domain: 'automation' }, { optional: 'traces that can\'t be read are said, not taken as no errors', fallback: null });
      if (!live()) return;
      const byItem = new Map(Object.keys(states).filter((k) => k.startsWith('automation.') && states[k].attributes && states[k].attributes.id).map((k) => [String(states[k].attributes.id), k]));
      const early = await this._earlyRead(runs0.map((x) => x.id), (id) => (runs0.find((x) => x.id === id) || {}).cfg);
      if (!live()) return;
      const runs = findRunIssues(Array.isArray(traces) ? traces : [], (i) => byItem.get(String(i)) || null);
      // (0.34.0) what can't work as written, what reads something that's gone, blueprints nothing uses
      const logicIssues = findLogicIssues(runs0.filter((x) => x.cfg), { state: (id) => states[id] || null });
      const exists = (id) => !!states[id] || this._entMap.has(id);
      const gone = findGoneReads({ states, sources: read.sources, dashboards: read.dashboards, isGroup: (id) => { const e = this._entMap.get(id); return !!(e && e.platform === 'group'); },
        dashIds: (cfg) => [...new Set(JSON.stringify(cfg || {}).match(ENTITY_RE) || [])] }, exists);
      // (0.39.0b9) a list, or a blueprint's uses, that couldn't be read is counted: "no unused blueprints" was said of none looked at
      const bps = {}, blueprints = [];
      let bpMissed = 0;
      for (const dom of ['automation', 'script']) { const got = await this._ws({ type: 'blueprint/list', domain: dom }, { optional: 'counted, and said', fallback: null }); if (!got) bpMissed++; bps[dom] = got || {}; }
      if (!live()) return;
      for (const b of findUnusedBlueprints(bps, read.logic)) {
        // (0.38.0rc13) the configs read are filled in and don't name their blueprint: every one in use was listed
        const got = await this._ws({ type: 'search/related', item_type: b.dom + '_blueprint', item_id: b.path }, { optional: 'one that can\'t be told isn\'t called unused; it is counted, and said', fallback: null });
        if (!live()) return;
        if (!got) bpMissed++;
        if (got && !(got[b.dom] || []).length) blueprints.push(b);
      }
      if (!this._sync.aside && this._storeMode === 'shared') await this._ha.quiet(this._sync.asideRead(), 'without it, what is meant is listed with the rest', null);
      if (!live()) return;
      r.res = { conflicts, orphans, config, broken, runs, early: this._earlyList(), runsMissed: !Array.isArray(traces), earlyMissed: !!early && !!early.missed, logicIssues, gone, missing: { missing, gone, broken }, readers, blueprints, bpMissed, gen: this._cfgGen || 0, tpl: null, attr: null, truth: null, looked: read.looked };
      // (what the slow reads found holds until they are read again, as long as no config was saved since)
      if (r.was && r.was.gen === r.res.gen) Object.assign(r.res, { tpl: r.was.tpl, attr: r.was.attr, truth: r.was.truth });
      this._hhMeant(r.res);
      // (0.38.0) what is parked and what is kept: the integration's own lists (a section of their own)
      await this._ha.quiet(this._parkedRead(), 'without it the section says it could not be read', null);
      r.res.parked = this._parkedKnown() || null;
      if (!live()) return;
      r.logic = runs0;
      // (Home's answer from here on; what is still to come is read into it)
      const done = () => { this._store.end(job, r.res); };
      // Home's light look counts the templates not true in a while too (the listener's times and a week of the sensors'
      // history: a few calls); the traps and the attributes wait for the page
      if (o.light) { r.res.truth = await this._hhTrueRead(runs0, live); done(); return; }
      done();
      r.busy = false; this._hhDraw();
      // every template's traps (each read by Home Assistant's own Jinja, a few at a time), and (0.35.0) the attributes
      // read held to the recorder's history: each drawn when it's ready
      await Promise.all([
        this._hhTemplates(runs0, live).then((t) => { if (live()) { r.res.tpl = t; done(); this._hhDraw(); } }),
        this._hhAttrs(runs0, live).then((a) => { if (live()) { r.res.attr = a; done(); this._hhDraw(); } }),
        this._hhTrueRead(runs0, live).then((t) => { if (live()) { r.res.truth = t; done(); this._hhDraw(); } }),
      ]);
    },
    // the functions an item is in
    _hhFns(id) {
      const e = this._entMap.get(id), fset = new Set(this._data.functions);
      return ((e && e.labels) || []).filter((l) => fset.has(l));
    },
    // "in Garage", "in Garage and Porch", "not in a function"
    _hhWhere(id) {
      const fns = this._hhFns(id);
      return fns.length ? T('hh_in', { fns: fns.map((l) => this._fnName(l)).join(', ') }) : T('hh_in_none');
    },
    _hhDraw() {
      const r = this._hh, pg = this._$.page;
      if (!r || !this._page || this._page.page !== 'health') return;
      let body;
      r.more = new Map();
      if (r.busy && !r.res) body = `<p class="muted" role="status">${T('hh_reading')}</p>`;
      else if (!r.res) body = '';
      else {
        // (0.37.0) Check every function above; then the sections as tabs, one in sight. Every section is drawn (a tab
        // only shows it), so switching is at once and a count never disagrees with its list.
        this._hhNow(r.res);
        const n = healthCounts(r.res), miss = healthMissed(r.res);
        // (the order is made when the home is read, not at every count that comes in: a tab doesn't move under the pointer)
        if (r.orderOf !== r.res) { r.orderOf = r.res; r.order = healthOrder(n, miss); }
        const title = { conf: T('hh_conf_title'), logic: T('hh_logic_title'), tpl: T('hh_tpl_title'), gone: T('hh_gone_title'), orph: T('hh_orphan_title'), cfg: T('hh_cfg_title'), runs: T('hh_runs_title'), park: T('hh_park_title') };
        const secs = { conf: this._hhConflictSec(), logic: this._hhLogicSec(), tpl: this._hhTplSec(), gone: this._hhGoneSec(), orph: this._hhOrphanSec(), cfg: this._hhConfigSec(), runs: this._hhRunsSec(), park: this._parkedHealthSec(r.res.parked) };
        // (0.39.0b8) Check every function leads once there are checks to run; until then it is the last thing here
        const run = this._hhRunSec(), first = this._data.functions.some((l) => this._checksOf(l).length);
        body = (first ? run : '') + this._hhSections(n, miss, secs, title) + (first ? '' : run);
      }
      this._put(pg, page({ phone: this._compact, help: 'home-health', cls: 'hhdlg', lead: T('hh_lead'),
        body: (r.err ? `<p class="lgerr" role="alert">${esc(r.err)}</p>` : '') + `<div class="hhbody">${body}</div>` }));
      this._hhToSec();
    },
    // (0.39.0b10) the sections with something in them, or that couldn't look at all there is, or are still read: a tab each, one in sight;
    // on a phone under one another, with a button for each that goes there. Those that were looked at and have nothing are together
    // behind the last, by how many (what was dismissed and what is kept is in them). Eight tabs of which six said 0 didn't fit
    // beside each other
    _hhSections(n, miss, secs, title) {
      const order = this._hh.order, none = order.filter((k) => n[k] === 0 && !miss[k]), some = order.filter((k) => !none.includes(k)), count = (k) => (n[k] === 0 && miss[k] ? '?' : n[k]);
      const rest = none.length ? P('hh_clear_n', none.length) : '', names = none.map((k) => esc(unhtml(title[k]))).join(', ');
      // (each a fold of its own: its name says it is empty, what it looked at is in it)
      const empties = () => none.map((k) => fold({ key: 'e-' + k, cls: 'hhempty', title: title[k], body: secs[k] })).join('');
      if (!some.length) return `<section class="hhpanel hhclear" data-key="clear"><p class="hhnone">${sign('ok')} ${T('hh_clear_all', { n: none.length })}</p>${empties()}</section>`;
      if (this._compact) {
        const jumps = some.length > 1 ? `<nav class="hhjumps" aria-label="${T('hh_title')}">${some.map((k) => btn({ kind: 'secondary', act: 'hh-tab', data: { v: k }, html: `${title[k]} <span class="fbn">${count(k) == null ? '…' : count(k)}</span>` })).join('')}</nav>` : '';
        return jumps + some.map((k) => secs[k]).join('') + (none.length ? fold({ key: 'clear', cls: 'hhclear', title: `${rest} <span class="muted">${names}</span>`, body: empties() }) : '');
      }
      const want = this._hhTab(), cur = some.includes(want) ? want : want || !some.length ? 'clear' : some[0];
      const panel = (k) => secs[k].replace('<section class="fbsec"', `<section class="fbsec hhpanel" role="tabpanel" aria-label="${esc(unhtml(title[k]))}"${k === cur ? '' : ' hidden'}`);
      return tabs({ act: 'hh-tab', value: cur, label: T('hh_title'), cls: 'hhtabs', items: some.map((k) => [k, title[k], count(k)]).concat(none.length ? [['clear', rest]] : []) })
        + some.map(panel).join('') + (none.length ? `<section class="hhpanel hhclear" role="tabpanel" data-key="clear" aria-label="${esc(rest)}"${cur === 'clear' ? '' : ' hidden'}>${empties()}</section>` : '');
    },
    // ... and to the one the address names, once it is there: on a phone they are under one another, and one with nothing in it is in a
    // fold on both
    _hhToSec() {
      const r = this._hh, want = this._hhTab();
      if (!want || !r.res || r.went === want) return;
      r.went = want;
      const el = this._$.page.querySelector(want === 'clear' ? '.hhbody .hhclear' : `.hhbody .fbsec[data-key="${want}"]`);
      for (let f = el && el.closest('details'); f; f = f.parentElement && f.parentElement.closest('details')) f.open = true;
      if (el && this._compact) el.scrollIntoView({ block: 'start' });
    },
    // a row's ⋮: the rest of its actions, kept until the dialog is drawn again (as Problems keeps its rows')
    _hhMoreBtn(k, items, what) {
      if (!items.length) return '';
      (this._hh.more || (this._hh.more = new Map())).set(k, items);
      return btn({ kind: 'icon', act: 'hh-more', icon: 'mdi:dots-vertical', data: { k }, label: T('prob_more_a', { what: unhtml(what) }) });
    },
    _hhMoreMenu(el) {
      const items = (this._hh && this._hh.more && this._hh.more.get(el.dataset.k)) || [];
      if (items.length) this._menu(el, items.map((x) => ({ act: x.act, icon: x.icon, text: x.text, data: x.data })));
    },
    // ---- (0.39.0b8) a row dismissed, as a function's problem can be: on every board, and in none of the counts. Kept by whose it
    // is and what was found (lib/health.js: foundKey), so it is listed again once that is another thing
    _hhDisBtn(list, x, what, was) {
      if (this._storeMode !== 'shared') return [];
      const { key, sig } = foundKey(list, x), name = unhtml(what);
      (this._hh.dis || (this._hh.dis = new Map())).set(key, sig);
      return [was ? btn({ kind: 'text', act: 'hh-undis', icon: 'mdi:eye-outline', text: T('tt_bring_back'), data: { k: key }, label: T('tt_bring_back_a', { name }) })
        : btn({ kind: 'text', act: 'hh-dis', icon: 'mdi:eye-off-outline', text: T('prob_dismiss'), title: /^n\d/.test(sig) ? T('hh_dis_t_worse') : T('hh_dis_t'), data: { k: key }, label: T('prob_dismiss_a', { what: name }) })];
    },
    // ... those dismissed of a section, under a fold at its end. line(x, i, true): the row, with Bring back
    _hhDisFold(...of) {
      const rows = of.map(([list, line]) => foundDismissed(this._hh.res, list).map((x, i) => line(x, 'd' + i, true))).flat();
      return rows.length ? fold({ key: 'dis-' + of[0][0], title: esc(P('prob_dismissed_n', rows.length)), body: rows.join('') }) : '';
    },
    async _hhDismiss(key, back) {
      const sig = this._hh && this._hh.dis && this._hh.dis.get(key);
      if (sig == null) return;
      const say = async (off) => {
        try { await this._sync.asidePut(key, off ? null : { level: 'meant', sig }); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return false; }
        this._asideHeard();
        return true;
      };
      if (await say(back)) this._toast(back ? T('hh_undis_done') : /^n\d/.test(sig) ? T('hh_dis_done_worse') : T('hh_dis_done'), [{ text: T('undo'), fn: () => { this._ha.quiet(say(!back), 'it says so if it can\'t', null); } }]);
    },
    // (0.39.0b9: k, the section: a ? where nothing was found and not all of it could be read, as its tab has)
    _hhHead(text, n, k) { return `${text} <span class="hhn">${n === 0 && k && healthMissed(this._hh.res)[k] ? '?' : n}</span>`; },
    _hhNone(text) { return `<p class="muted hhnone">${text}</p>`; },
    // (0.39.0b9) a section's rows under what it couldn't read of what it looks at (missed: said in words, '' when all was). With no
    // rows, none is what it says when all was read; when not, that there was none in what was (lib/looked.js)
    _hhRows(rows, none, missed = '') {
      const how = looked({ of: 1, found: rows.length, failed: !!missed });
      return (missed ? `<p class="hhbad" role="status">${esc(missed)}</p>` : '') + (how === 'found' ? rows.join('') : how === 'cant' ? this._hhNone(T('hh_none_read')) : none ? this._hhNone(none) : '');
    },
    // the automations and scripts whose configuration couldn't be read, for the sections that go through every one
    _hhMissLogic() { const k = this._hh.res.looked; return k.read < k.logic ? T('hh_part', { what: P('hh_missed_logic', k.logic - k.read) }) : ''; },
    // ---- check every function
    // what came of it is how the checks stand (0.39.0b9), whoever ran them last: run is only how far this run is
    // (0.39.0b10) first the checks that failed, each with why, as the way to it; under them when they were run, and the way to run them all
    _hhRunSec() {
      const run = this._hh.run, going = !!run && !run.end, all = this._hhStands(), was = this._hhStale(), line = this._hhRunLine(), sec = (body) => section({ key: 'run', title: T('hh_run_title'), body });
      const note = `<p class="vnote">${T('hh_run_note')}</p>`;
      if (!all.length) return sec(note + this._hhNone(T('hh_run_none')));
      if (going) return sec(`<div class="hhprog" role="status">${T('hh_run_progress', { i: run.i + 1, n: run.n, name: esc(this._fnName(run.label)) })}</div>`
        + btn({ kind: 'secondary', act: 'hh-run-stop', icon: 'mdi:stop', text: run.stop ? T('hh_run_stopping') : T('hh_run_stop'), disabled: run.stop }));
      // (one with no answer right after a run is one that couldn't be replayed)
      const over = !!run && !run.cancelled, bad = all.filter((x) => x.failed || x.unsure || (over && x.old));
      const rows = bad.map((x) => {
        const id = this._checkFirstBad(x.label), c = id && this._checksOf(x.label).find((y) => y.id === id), r = c && this._checkResOf(x.label).get(id), n = x.failed + x.unsure;
        const say = [x.failed ? P('hh_run_fn_failed', x.failed) : '', x.unsure ? P('hh_run_fn_unsure', x.unsure) : '', over && x.old ? P('hh_run_fn_notrun', x.old) : ''].filter(Boolean).join(' · ');
        return result({ key: 'run-' + x.label, how: x.failed ? 'bad' : 'unsure', go: true, act: 'go', data: { label: x.label, panel: 'checks', item: id || '' }, title: esc(this._fnName(x.label)),
          say: say + (r ? `${n > 1 ? '. ' + T('hh_run_first') : ': '}<b>${esc(c.name)}</b>. ${ended(esc(this._checkWhy(c, r)))}` : '') });
      }).join('');
      const said = (was ? `<p class="hhnew">${T('hh_run_updated', { was: esc(was), now: esc(this._hass.config.version) })}</p>` : '')
        + (run && run.cancelled ? `<p class="hhbad">${T('hh_run_cancelled', { done: run.i, n: run.n })}</p>` : '') + (line ? `<p class="muted" role="status">${line}</p>` : note);
      // (filled when it is what wants doing: none run yet, or Home Assistant is another since)
      return sec(`${rows}<div class="hhrun"><div>${said}</div>${btn({ kind: was || !line ? 'primary' : 'secondary', act: 'hh-run', icon: 'mdi:flask-outline', text: P('hh_run_btn', all.length), title: T('hh_run_note') })}</div>`);
    },
    // every function with saved checks, one after another in the one sandbox engine (never a second: 0.16.1); a
    // Cancel (or closing) stops after the function in hand, and what's done is kept
    async _hhRun() {
      const r = this._hh;
      if (!r || (r.run && !r.run.end)) return;
      const labels = this._data.functions.filter((l) => this._checksOf(l).length);
      if (!labels.length) return;
      const run = r.run = { i: 0, n: labels.length, label: labels[0], stop: false, end: false, cancelled: false };
      this._hhDraw();
      while (run.i < labels.length && !run.stop && this._hh === r) {
        run.label = labels[run.i];
        this._hhDraw();
        // (0.36.4, B07, D28) one that couldn't be replayed has no answer then, and is said to be not replayed, never a pass
        try { await this._runChecks(run.label, null, true); } catch (e) { this._ha.report('task', 'check every function', e); }
        run.i++;
        if (!(await this._clock.sleep(0))) break;
      }
      run.end = true;
      run.cancelled = run.i < run.n;
      this._renderList();
      if (this._hh === r) this._hhDraw();
    },
    _hhRunStop() {
      const r = this._hh;
      if (!r || !r.run || r.run.end) return;
      r.run.stop = true;
      this._hhDraw();
    },
    // the version of Home Assistant an answer of the checks is from, when it is another now ('' when none is: the list's Tools button
    // wants a look then)
    _hhStale() {
      const ver = this._hass && this._hass.config && this._hass.config.version;
      if (!this._data || !ver) return '';
      for (const l of this._data.functions) for (const x of this._checkResOf(l).values()) if (x.ha && x.ha !== ver) return x.ha;
      return '';
    },
    // ---- conflicts
    // those said to be meant, apart (0.39.0), and (0.39.0b8) every other row that was dismissed: they count nowhere
    _hhMeant(res) {
      // (0.39.0b11) an entity that's gone is one row (lib/health.js: goneOnce); a function where it was dismissed isn't among those that
      // name it
      const at = (who, p) => { const fns = this._hhFns(who); return fns.length ? fns.filter((l) => !((this._data.layouts[l] || {}).dismissed || []).some((d) => d && d.k === probKey(p))) : ['']; };
      if (res.missing) Object.assign(res, goneOnce(res.missing, at));
      setFound(res, this._sync.aside);
      const all = res.conflicts.concat(res.meant || []), by = (x, y) => (x.entity < y.entity ? -1 : x.entity > y.entity ? 1 : 0);
      res.meant = all.filter((c) => this._cflMeant(c)).sort(by);
      res.conflicts = all.filter((c) => !res.meant.includes(c)).sort(by);
    },
    _hhConflictSec() {
      const { conflicts: list, meant = [] } = this._hh.res;
      // (0.39.0) each can be looked into (does it happen, has it), and said to be meant: those are under a fold
      const line = (c, i, was) => row({
        key: 'conf-' + conflictKey(c), cls: 'hhrow', lead: '<ha-icon icon="mdi:call-split"></ha-icon>', title: this._cflTag(c) + ' ' + this._conflictHead(c),
        sub: (was ? `<span class="cflm">${esc(this._cflMeantText(this._cflMeant(c)))}</span> ` : '') + this._conflictWho(c, (k) => this._hhWhere(k)),
        actions: this._cflActs(c),
        more: this._hhMoreBtn((was ? 'meant-' : 'conf-') + i, [c.a.who, c.b.who].map((k) => ({ act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(k) }), data: { key: k } })), T('hh_conf_title')),
      });
      const body = `<p class="vnote">${T('hh_conf_note')}</p>` + this._hhRows(list.map((c, i) => line(c, i)), meant.length ? T('hh_conf_only_meant') : T('hh_conf_none'), this._hhMissLogic())
        + (meant.length ? fold({ key: 'meant', title: P('cfl_meant_n', meant.length), body: meant.map((c, i) => line(c, i, true)).join('') }) : '');
      return section({ key: 'conf', title: this._hhHead(T('hh_conf_title'), list.length, 'conf'), body });
    },
    // ---- (0.34.0) what can't work as written
    // (0.35.0) the attributes automations and scripts read, against what the recorder's history shows each entity had
    // (attrRefs, attrSeen, findAttrIssues: an entity with no history, or recorded without attributes, is left out)
    async _hhAttrs(logic, live) {
      const states = this._hass.states;
      const refs = attrRefs(logic.filter((x) => x.cfg)).filter((x) => states[x.ent]);
      const every = [...new Set(refs.map((x) => x.ent))].sort(), ents = every.slice(0, ATTR_MAX);
      if (!ents.length) return { list: [], n: 0, missed: 0, capped: 0 };
      // (0.36.4, B12) every recorded change, attribute-only ones too (significant_changes_only off): an attribute that
      // showed only between two states is seen. (B08) a part of the history that couldn't be read is counted, and its
      // entities aren't judged
      const to = Date.now(), from = to - ATTR_DAYS * 86400000, hist = {}, unread = new Set();
      for (let i = 0; i < ents.length; i += ATTR_AT_ONCE) {
        const part = ents.slice(i, i + ATTR_AT_ONCE);
        const got = await this._ws({ type: 'history/history_during_period', start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString(),
          entity_ids: part, include_start_time_state: true, significant_changes_only: false, minimal_response: false, no_attributes: false },
        { optional: 'a part of the history that can\'t be read is counted and its entities left out', fallback: null });
        if (!live()) return null;
        if (!got) part.forEach((e) => unread.add(e));
        Object.assign(hist, got || {});
      }
      const list = findAttrIssues(refs.filter((x) => !unread.has(x.ent)), attrSeen(hist), { state: (id) => states[id] || null });
      return { list, n: ents.length, to, missed: unread.size, capped: every.length - ents.length };
    },
    _hhLogicSec() {
      const attr = this._hh.res.attr, list = (this._hh.res.logicIssues || []).concat(attr ? attr.list : []), nm = (k) => esc(this._nameOf(k)), of = (x) => (x.kind === 'unknown_attr' ? 'attr' : 'logicIssues');
      const where = { trigger: T('hh_at_trigger'), condition: T('hh_at_condition'), action: T('hh_at_action') };
      const line = (x, i, was) => {
        let title;
        if (x.kind === 'never_state') title = x.near ? T('hh_never_near', { name: nm(x.id), ent: esc(this._nameOf(x.ent)), v: esc(x.value), near: esc(x.near) })
          : x.opts ? T('hh_never_opts', { name: nm(x.id), ent: esc(this._nameOf(x.ent)), v: esc(x.value) }) : T('hh_never', { name: nm(x.id), ent: esc(this._nameOf(x.ent)), v: esc(x.value) });
        else if (x.kind === 'unknown_attr') {
          const n = Math.max(1, Math.round(((attr && attr.to) - x.from) / 86400000) || 1);
          title = x.near ? P('hh_attr_near', n, { name: nm(x.id), ent: esc(this._nameOf(x.ent)), attr: esc(x.attr), near: esc(x.near) })
            : P('hh_attr', n, { name: nm(x.id), ent: esc(this._nameOf(x.ent)), attr: esc(x.attr) });
        } else if (x.kind === 'wrong_kind') title = T('hh_wrong_kind', { name: nm(x.id), action: esc(x.action), ent: esc(this._nameOf(x.ent)), dom: esc(x.ent.split('.')[0]) });
        else title = T('hh_trigger_id', { name: nm(x.id), tid: esc(x.tid) });
        return row({ key: 'lg-' + i + '-' + x.kind + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.kind === 'never_state' ? 'mdi:help-rhombus-outline' : x.kind === 'unknown_attr' ? 'mdi:tag-off-outline' : x.kind === 'wrong_kind' ? 'mdi:swap-horizontal' : 'mdi:identifier'}"></ha-icon>`,
          title, sub: esc(`${where[x.at] || ''} · ${this._hhWhere(x.id)}`) + (x.kind === 'unknown_attr' ? ' · ' + esc(x.has.length ? T('hh_attr_has', { list: x.has.slice(0, 8).join(', ') + (x.has.length > 8 ? T('and_more', { n: x.has.length - 8 }) : '') }) : T('hh_attr_has_none')) : ''),
          actions: [btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('hh_open_ha'), data: { key: x.id } }), ...this._hhDisBtn(of(x), x, title, was)] });
      };
      const missed = [this._hhMissLogic(), attr && attr.missed ? P('hh_attr_missed', attr.missed) : '', attr && attr.capped ? P('hh_attr_capped', attr.capped) : ''].filter(Boolean).join(' ');
      const body = `<p class="vnote">${T('hh_logic_note')}</p>` + this._hhRows(list.map((x, i) => line(x, i)), attr ? T('hh_logic_none') : '', missed) + (attr ? '' : `<p class="muted" role="status">${T('hh_attr_reading')}</p>`)
        + this._hhDisFold(['logicIssues', line], ['attr', line]);
      return section({ key: 'logic', title: this._hhHead(T('hh_logic_title'), list.length, 'logic'), body });
    },
    // ---- (0.34.0) every template's traps (Template Studio's own), each read by Home Assistant's Jinja
    async _hhTemplates(logic, live) {
      const all = [];
      logic.forEach((x) => { if (x.cfg && !inputsOnly(x.cfg)) tplFields(x.cfg).forEach((f) => all.push({ id: x.id, f })); });
      const every = [...new Set(all.map((x) => x.f.template))], texts = every.slice(0, TPL_MAX), parsed = new Map();
      for (let i = 0; i < texts.length; i += TPL_AT_ONCE) {
        const part = texts.slice(i, i + TPL_AT_ONCE);
        const got = await Promise.all(part.map((t) => this._ws({ type: 'functions_board/template_parse', template: t }, { optional: 'a template that can\'t be read is counted', fallback: null })));
        if (!live()) return null;
        part.forEach((t, j) => parsed.set(t, got[j]));
      }
      const exists = (id) => !!this._hass.states[id] || this._entMap.has(id), out = [];
      // (0.39.0b9) one Home Assistant's parser refuses: with the line it stopped at it is a finding, and with none (longer or deeper
      // than is read) it wasn't looked at. It counted as looked at with nothing found
      const wrong = (p) => !!p && !p.ok && !!p.error && p.error.line != null;
      all.forEach(({ id, f }) => {
        const p = parsed.get(f.template);
        if (!p || (!p.ok && !wrong(p))) return;
        const traps = p.ok ? tplTraps(p, { limited: !!f.limited, exists }).filter((t) => HH_TRAPS.has(t.id)) : [{ id: 'syntax', sev: 'error', text: T('hh_tpl_syntax', { line: p.error.line, e: esc(p.error.message) }) }];
        if (traps.length) out.push({ id, place: f.place, path: f.path, template: f.template, limited: !!f.limited, traps });
      });
      // (0.36.4, B08) what couldn't be read and what was past the cap are said, not taken as clear
      return { list: out, n: texts.length, of: all.length, missed: texts.filter((t) => { const p = parsed.get(t); return !p || (!p.ok && !wrong(p)); }).length, capped: every.length - texts.length };
    },
    // ---- (0.37.0) templates not true in a while (lib/tpltrue.js): template binary sensors that haven't been on, and
    // automations no template trigger has started, in a week or a month. From what the integration has listened to
    // (functions_board/template_watch, tplwatch.py) and, for the first week, what Home Assistant itself has kept: the
    // recorder's history of the sensors, each automation's last_triggered and the logbook's "via template" runs.
    // Kept for the session (_hhTrueKept: Problems reads a function's own from it). logic: [{ id, cfg }].
    async _hhTrueRead(logic, live) {
      const watch = await this._ws({ type: 'functions_board/template_watch' }, { optional: 'an integration from before 0.37.0 (updated, not yet restarted) has no such command: the part is left out', fallback: null });
      if (!live()) return null;
      if (!watch || !watch.sensors) return this._hhTrueKeep({ off: true, list: [], dismissed: [], n: 0, missed: 0 });
      const states = this._hass.states, now = Date.now(), skew = now - (watch.now || now / 1000) * 1000, ms = (t) => (t ? t * 1000 + skew : null), from = now - TRUE_WEEK;
      const made = (id) => { const e = this._entMap.get(id); return e && typeof e.created_at === 'number' && e.created_at > 0 ? e.created_at * 1000 : null; };
      const items = [];
      let missed = 0;
      // the sensors: when each was last on, from the listener, the recorder's week, and now
      const sens = Object.keys(watch.sensors).filter((id) => states[id]).sort();
      // (0.37.1) 500 at a time, the command's limit: asked for up to 5,000 at once, a home with more than 500 template
      // sensors had the whole read refused, and every sensor's template went unread
      const src = { sources: {} };
      for (let i = 0; i < sens.length; i += 500) {
        const r = await this._ws({ type: 'functions_board/sources', entity_ids: sens.slice(i, i + 500) }, { optional: 'without its template a sensor is still listed, and a dismissal stands for whatever it says', fallback: null });
        if (!live()) return null;
        Object.assign(src.sources, (r && r.sources) || {});
      }
      for (let i = 0; i < sens.length; i += TRUE_AT_ONCE) {
        const part = sens.slice(i, i + TRUE_AT_ONCE);
        const got = await this._ws({ type: 'history/history_during_period', start_time: new Date(from).toISOString(), end_time: new Date(now).toISOString(),
          entity_ids: part, include_start_time_state: true, significant_changes_only: false, minimal_response: true, no_attributes: true },
        { optional: 'a part of the history that can\'t be read is counted: its sensors are judged by what the integration has kept alone', fallback: null });
        if (!live()) return null;
        if (!got) missed += part.length;
        part.forEach((id) => {
          const rows = (got && got[id]) || [], w = watch.sensors[id], rule = src && src.sources && src.sources[id] && src.sources[id].rule, tpl = rule && typeof rule.state === 'string' ? rule.state : '';
          // (0.37.2, N31) when it went off, not only when it came on; (N45) the recorder's week counts only when its
          // rows go back to the week's start (include_start_time_state gives a row there when it had the state then)
          const last = Math.max(ms(w.on) || 0, ms(w.off) || 0, lastOnFrom(rows, now) || 0, states[id].state === 'on' ? now : 0) || null;
          const covered = rows.length > 0 && (rows[0].lu != null ? rows[0].lu : rows[0].lc) * 1000 <= from + 1000;
          items.push({ key: 'sensor|' + id, kind: 'sensor', id, created: made(id), first: ms(w.first), reset: ms(w.reset), last, recorded: covered, sig: tpl ? tplSig(tpl) : null, template: tpl, mark: w.sig || null });
        });
      }
      // the automations with a template trigger (one turned off is off on purpose): the listener's time; last_triggered
      // when a template is all that starts it; else the logbook's runs "via template", asked only when it ran this week
      const need = [];
      logic.forEach((x) => {
        const st = states[x.id];
        if (!x.cfg || !x.id.startsWith('automation.') || !st || st.state !== 'on') return;
        const tt = templateTriggers(x.cfg);
        if (!tt.templates.length) return;
        const w = (watch.autos || {})[x.id] || {}, ran = Date.parse((st.attributes && st.attributes.last_triggered) || '') || null;
        const it = { key: 'trigger|' + x.id, kind: 'trigger', id: x.id, created: made(x.id), first: ms(w.first), reset: ms(w.reset), last: Math.max(ms(w.fired) || 0, tt.only && ran ? ran : 0) || null, recorded: true, sig: tplSig(tt.templates), template: tt.templates[0], more: tt.templates.length - 1, mark: w.sig || null,
          // (0.38.0rc20) the stretches it was turned off (still off: until now), which count as unwatched for it
          offs: (w.offs || []).map((g) => [ms(g[0]), ms(g[1])]).concat(w.off_at ? [[ms(w.off_at), now]] : []) };
        if (!tt.only && ran && ran >= from && !(it.last && it.last >= from)) need.push(it);
        items.push(it);
      });
      for (let i = 0; i < need.length; i += TRUE_LOG_AT_ONCE) {
        const part = need.slice(i, i + TRUE_LOG_AT_ONCE);
        const rows = await this._ws({ type: 'logbook/get_events', start_time: new Date(from).toISOString(), end_time: new Date(now).toISOString(), entity_ids: part.map((x) => x.id) },
          { optional: 'a part of the logbook that can\'t be read is counted, and its automations aren\'t judged', fallback: null });
        if (!live()) return null;
        part.forEach((it) => {
          if (!rows) { it.recorded = false; it.first = null; it.created = null; missed++; return; }
          // (0.37.1, a second review: M1) it ran this week, and the logbook has nothing for it: the logbook doesn't cover
          // it (kept for less, or left out), so its week isn't known from there (only from what the integration watched)
          const mine = rows.filter((r) => r.entity_id === it.id);
          if (!mine.length) { it.recorded = false; return; }
          const t = mine.filter((r) => typeof r.source === 'string' && r.source.endsWith(VIA_TEMPLATE)).reduce((m, r) => Math.max(m, r.when * 1000), 0);
          if (t) it.last = Math.max(it.last || 0, t);
        });
      }
      // (0.37.2, N32) the template marks seen now, to the integration: one edited since it last saw it starts its
      // clock again (answered now, so it counts at once). A sensor whose template couldn't be read sends none
      const marks = Object.fromEntries(items.filter((x) => x.sig && x.sig !== x.mark).map((x) => [x.key, x.sig]));
      if (Object.keys(marks).length) {
        const r = await this._ws({ type: 'functions_board/template_watch_marks', marks }, { optional: 'an integration from before 0.37.2 keeps no marks: an edited template is judged as before', fallback: null });
        if (!live()) return null;
        Object.entries((r && r.reset) || {}).forEach(([k, t]) => { const x = items.find((y) => y.key === k); if (x) x.reset = ms(t); });
      }
      // (0.37.2, N15) the stretches nobody was listening; (N16) a dismissal's time on this clock
      const gaps = (watch.gaps || []).map((g) => [ms(g[0]), ms(g[1])]);
      const dismissed = Object.fromEntries(Object.entries(watch.dismissed || {}).map(([k, d]) => [k, Object.assign({}, d, { at: ms(d.at) })]));
      return this._hhTrueKeep(Object.assign(notTrue(items.map((x) => Object.assign(x, { sig: x.sig || '' })), dismissed, now, gaps), { n: items.length, missed, since: ms(watch.since), gaps }));
    },
    _hhTrueKeep(res) { this._hhTrueKept = Object.assign(res, { at: Date.now() }); return res; },
    // for Problems: a function's own, read in the background when nothing recent is kept (every automation's config
    // comes from the cache); the Problems drawer is drawn again when it's ready
    _hhTruePrime() {
      const k = this._hhTrueKept;
      if (this._hhTrueBusy || (k && Date.now() - k.at < TRUE_KEEP_MS)) return;
      this._hhTrueBusy = true;
      const job = async () => {
        try {
          const ids = this._logicIds().filter((id) => id.startsWith('automation.'));
          const cfgs = await Promise.all(ids.map((id) => this._ha.quiet(this._liveConfig(id), 'an automation whose config can\'t be read isn\'t judged', null)));
          await this._hhTrueRead(ids.map((id, i) => ({ id, cfg: cfgs[i] })), () => true);
        } finally { this._hhTrueBusy = false; }
        if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._openProblems(!!this._dw.state.dismissed);
      };
      this._ha.quiet(job(), 'whatever is not read leaves the part out of Problems', null);
    },
    _hhTrueOf(label) {
      const k = this._hhTrueKept;
      return k && !k.off ? k.list.filter((x) => this._fnsOfKey(x.id).includes(label)) : [];
    },
    // a row: what it is, how long it hasn't been true, Explain, and a Dismiss worded by what it does
    _hhTrueRow(x, where, dismissed) {
      const nm = this._nameOf(x.id);
      const when = x.last ? T('tt_last', { t: ago(new Date(x.last).toISOString()) }) : T('tt_never');
      const title = x.kind === 'sensor' ? (x.level === 'month' ? T('tt_sensor_month', { name: esc(nm) }) : T('tt_sensor_week', { name: esc(nm) }))
        : x.level === 'month' ? T('tt_trigger_month', { name: esc(nm) }) : T('tt_trigger_week', { name: esc(nm) });
      const acts = [btn({ kind: 'text', act: 'tt-explain', icon: 'mdi:code-braces', text: T('hh_tpl_explain'), data: { k: x.key }, disabled: !x.template })];
      acts.push(dismissed ? btn({ kind: 'text', act: 'tt-back', icon: 'mdi:eye-outline', text: T('tt_bring_back'), data: { k: x.key }, label: T('tt_bring_back_a', { name: nm }) })
        : btn({ kind: 'text', act: 'tt-dismiss', icon: 'mdi:eye-off-outline', text: x.level === 'month' ? T('tt_dis_month') : T('tt_dis_week'), title: x.level === 'month' ? T('tt_dis_month_t') : T('tt_dis_week_t'), data: { k: x.key }, label: T('tt_dis_a', { what: x.level === 'month' ? T('tt_dis_month') : T('tt_dis_week'), name: nm }) }));
      // (0.37.2, N15) and how much of it nobody was listening (under a tenth, or it wouldn't be listed)
      const gap = x.unwatched >= 3600000 ? (x.unwatched >= 86400000 ? P('tt_gap_d', Math.round(x.unwatched / 86400000)) : P('tt_gap_h', Math.round(x.unwatched / 3600000))) : '';
      const sub = [when, gap, dismissed ? (x.until === 'edited' ? T('tt_until_edited') : T('tt_until_month')) : '', where === 'health' ? this._hhWhere(x.id) : ''].filter(Boolean).join(' · ');
      return row({ key: 'tt-' + x.key, cls: where === 'health' ? 'hhrow' : 'pqrow', lead: `<ha-icon icon="${x.kind === 'sensor' ? 'mdi:toggle-switch-off-outline' : 'mdi:sleep'}"></ha-icon>`, title, sub: esc(sub), actions: acts });
    },
    // in Home health's Templates tab, under the traps
    _hhTrueSec() {
      const r = this._hh.res.truth;
      if (!r) return section({ key: 'true', title: T('tt_title'), body: `<p class="muted" role="status">${T('tt_reading')}</p>` });
      if (r.off) return section({ key: 'true', title: T('tt_title'), body: `<p class="muted">${T('tt_off')}</p>` });
      const dis = r.dismissed.length ? fold({ cls: 'ttdis', title: esc(P('tt_dismissed_n', r.dismissed.length)), body: r.dismissed.map((x) => this._hhTrueRow(x, 'health', true)).join('') }) : '';
      if (!r.n) return section({ key: 'true', title: this._hhHead(T('tt_title'), 0), body: this._hhNone(T('tt_zero')) });
      const body = `<p class="vnote">${P('tt_note', r.n)}</p>` + this._hhRows(r.list.map((x) => this._hhTrueRow(x, 'health', false)), T('tt_none'), r.missed ? P('tt_missed', r.missed) : '') + dis;
      return section({ key: 'true', title: this._hhHead(T('tt_title'), r.list.length), body });
    },
    // in a function's Problems, with the quiet automations: worth a look, never an error
    _hhTrueProbHtml(label) {
      const list = this._hhTrueOf(label);
      if (!list.length) return '';
      return `<div class="pquiet ptrue"><div class="pqhead"><b><ha-icon icon="mdi:code-braces"></ha-icon>${T('tt_title')}</b></div>${list.map((x) => this._hhTrueRow(x, 'problems', false)).join('')}</div>`;
    },
    _hhTrueFind(key) {
      const r = (this._hh && this._hh.res && this._hh.res.truth) || this._hhTrueKept;
      return r ? r.list.concat(r.dismissed).find((x) => x.key === key) || null : null;
    },
    _hhTrueExplain(key) {
      const x = this._hhTrueFind(key);
      if (!x || !x.template) return;
      this._txOpen({ key: x.id, name: this._nameOf(x.id), sources: [{ place: x.kind === 'sensor' ? T('ts_src_state') : T('tt_place_trigger'), template: x.template, limited: x.kind === 'trigger' }] });
    },
    // dismissed (at a week: until a month; at a month: until its template is edited) or brought back: kept by the
    // integration, shared by every board. What's shown is worked out again from what's kept.
    async _hhTrueDismiss(key, back) {
      const x = this._hhTrueFind(key);
      if (!x) return;
      try { await this._sync.asidePut(key, back ? null : { level: x.level, sig: x.sig }); } catch (e) { this._toast(T('tt_dis_failed', { e: errText(e) })); return; }
      const all = [this._hh && this._hh.res && this._hh.res.truth, this._hhTrueKept].filter((r) => r && !r.off);
      const dismissed = this._sync.aside || {};
      [...new Set(all)].forEach((r) => {
        const every = r.list.concat(r.dismissed).map((y) => Object.assign({}, y));
        Object.assign(r, notTrue(every, dismissed, Date.now(), r.gaps));
      });
      this._hhTrueDrawn();
      this._toast(back ? T('tt_back_done', { name: this._nameOf(x.id) }) : x.level === 'month' ? T('tt_dis_month_done', { name: this._nameOf(x.id) }) : T('tt_dis_week_done', { name: this._nameOf(x.id) }),
        [{ text: T('undo'), fn: () => { this._ha.quiet(back ? this._hhTrueRedismiss(key, x) : this._hhTrueDismiss(key, true), 'it says so if it can\'t', null); } }]);
    },
    // (an Undo of Bring back: dismissed again as it was)
    async _hhTrueRedismiss(key, x) {
      await this._sync.asidePut(key, { level: x.until === 'edited' ? 'month' : 'week', sig: x.sig });
      this._hhTrueTheirs();
    },
    _hhTrueDrawn() {
      if (this._page && this._page.page === 'health' && this._hh) this._hhDraw();
      if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._openProblems(!!this._dw.state.dismissed);
    },
    // another board dismissed one or brought one back: what's kept here is read again when next looked at
    _hhTrueTheirs() {
      this._hhTrueKept = null;
      if (this._page && this._page.page === 'health' && this._hh && this._hh.res && this._hh.res.truth && !this._hh.busy) {
        const r = this._hh, live = () => this._hh === r;
        const again = this._hhTrueRead(r.logic || [], live).then((t) => { if (live() && t) { r.res.truth = t; this._hhDraw(); } });
        this._ha.quiet(again, 'whatever is not read stays as it was', null);
      } else if (this._dw.state && this._dw.state.mode === 'problems' && !this._page) this._hhTruePrime();
    },
    _hhTplSec() {
      const t = this._hh.res.tpl;
      if (!t) return section({ key: 'tpl', title: T('hh_tpl_title'), body: `<p class="muted" role="status">${T('hh_tpl_reading')}</p>` + this._hhTrueSec() });
      const nm = (k) => esc(this._nameOf(k));
      const dis = foundDismissed(this._hh.res, 'tpl');
      this._hh.tplRows = t.list.concat(dis);
      const missed = [this._hhMissLogic(), t.missed ? P('hh_tpl_missed', t.missed) : '', t.capped ? P('hh_tpl_capped', t.capped) : ''].filter(Boolean).join(' ');
      const line = (x, i, was) => row({
        key: 'tpl-' + i + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.traps.some((y) => y.sev === 'error') ? 'mdi:alert-circle' : 'mdi:code-braces'}"></ha-icon>`,
        title: T('hh_tpl_row', { name: nm(x.id), place: esc(tplPlace(x.path)) }),
        sub: x.traps.map((y) => esc(unhtml(y.text))).join(' · '),
        actions: [btn({ kind: 'text', act: 'hh-explain', icon: 'mdi:code-braces', text: T('hh_tpl_explain'), data: { i: this._hh.tplRows.indexOf(x) } }), ...this._hhDisBtn('tpl', x, T('hh_tpl_row', { name: nm(x.id), place: esc(tplPlace(x.path)) }), was)],
        more: this._hhMoreBtn('tpl-' + i, [{ act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(x.id) }), data: { key: x.id } }], T('hh_tpl_title')),
      });
      const body = (t.n ? `<p class="vnote">${P('hh_tpl_note', t.n)}</p>` : '') + this._hhRows(t.list.map((x, i) => line(x, i)), t.n ? T('hh_tpl_none') : T('hh_tpl_zero'), missed)
        + this._hhDisFold(['tpl', line]);
      // (0.37.0) and, under them, the templates that haven't been true in a while
      return section({ key: 'tpl', title: this._hhHead(T('hh_tpl_title'), t.list.length, 'tpl'), body: body + this._hhTrueSec() });
    },
    // Explain, on the template as it is in its automation (its traps there, with their fixes)
    _hhExplain(i) {
      const x = this._hh && this._hh.tplRows && this._hh.tplRows[+i];
      if (!x) return;
      this._closeModal();
      this._txOpen({ key: x.id, name: this._nameOf(x.id), sources: [{ place: tplPlace(x.path), template: x.template, limited: x.limited, path: x.path }] });
    },
    // ---- (0.34.0) what reads something that's gone
    _hhGoneSec() {
      const list = this._hh.res.gone || [];
      const line = (x, i, was) => {
        const ids = x.gone.slice(0, 6).join(', ') + (x.gone.length > 6 ? T('and_more', { n: x.gone.length - 6 }) : '');
        const who = x.kind === 'dashboard' ? esc(x.title) : esc(this._nameOf(x.who));
        const title = x.kind === 'dashboard' ? P('hh_gone_dash', x.gone.length, { name: who }) : x.kind === 'scene' ? P('hh_gone_scene', x.gone.length, { name: who })
          : x.kind === 'group' ? P('hh_gone_group', x.gone.length, { name: who }) : P('hh_gone_helper', x.gone.length, { name: who });
        const act = x.kind === 'dashboard' ? btn({ kind: 'text', act: 'hh-dash', icon: 'mdi:view-dashboard-outline', text: T('hh_gone_open_dash'), data: { path: x.path } })
          : x.kind === 'scene' ? btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('hh_open_ha'), data: { key: x.who } })
            : btn({ kind: 'text', act: 'hh-settings', icon: 'mdi:cog-outline', text: T('hh_settings'), data: { key: x.who } });
        return row({ key: 'gone-' + i + '-' + x.who, cls: 'hhrow', lead: '<ha-icon icon="mdi:link-off"></ha-icon>', title, sub: esc(ids) + (x.kind === 'dashboard' ? '' : ' · ' + esc(this._hhWhere(x.who))), actions: [act, ...this._hhDisBtn('gone', x, title, was)] });
      };
      // (0.39.0b11) one that is named in several places: first, as one thing to put right, with all that name it; the way to each is in
      // its menu
      const names = (y) => (y.kind === 'dashboard' ? T('hh_gone_by_dash', { name: y.title }) : `${this._nameOf(y.who)}${this._hhFns(y.who).length ? ` (${this._hhFns(y.who).map((l) => this._fnName(l)).join(', ')})` : ''}`);
      const toOf = (y) => (y.kind === 'dashboard' ? { act: 'hh-dash', icon: 'mdi:view-dashboard-outline', text: T('hh_open_it', { name: y.title }), data: { path: y.path } }
        : y.kind === 'logic' || y.kind === 'scene' ? { act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(y.who) }), data: { key: y.who } } : { act: 'hh-settings', icon: 'mdi:cog-outline', text: T('hh_open_it', { name: this._nameOf(y.who) }), data: { key: y.who } });
      const one = (x, i, was) => { const l = x.by.map(names), title = P('hh_gone_many', l.length, { id: esc(x.id) });
        return row({ key: 'lost-' + x.id, cls: 'hhrow', lead: '<ha-icon icon="mdi:link-variant-off"></ha-icon>', title, sub: esc(l.slice(0, 6).join(' \u00b7 ')) + (l.length > 6 ? T('and_more', { n: l.length - 6 }) : ''),
          actions: [btn({ kind: 'text', act: 'prob-replace', icon: 'mdi:swap-horizontal-bold', text: T('rep_btn'), data: { ref: x.id, scope: 'home' }, label: T('hh_gone_rep_a', { id: x.id }) }), ...this._hhDisBtn('lost', x, title, was)], more: this._hhMoreBtn('lost-' + x.id, x.by.map(toOf), x.id) }); };
      const lost = this._hh.res.lost || [];
      const missed = this._lookedMissed(Object.assign({}, this._hh.res.looked, { nrMissed: false }));
      const body = `<p class="vnote">${T('hh_gone_note')}</p>` + this._hhRows(lost.map((x, i) => one(x, i)).concat(list.map((x, i) => line(x, i))), T('hh_gone_none'), missed ? T('hh_part', { what: missed }) : '') + this._hhDisFold(['lost', one], ['gone', line]);
      return section({ key: 'gone', title: this._hhHead(T('hh_gone_title'), lost.length + list.length, 'gone'), body });
    },
    // ---- helpers nothing uses
    _hhOrphanSec() {
      const { orphans, looked } = this._hh.res;
      const what = [P('hh_looked_logic', looked.read), looked.helpers ? T('hh_looked_helpers') : '', T('hh_looked_groups'), looked.nodered ? T('hh_looked_nr') : '', looked.dashboards ? P('hh_looked_dash', looked.dashboards) : T('hh_looked_dash_none')].filter(Boolean).join(', ');
      // (0.36.4, B08) what couldn't be read: no helper is called unused then
      const missed = this._lookedMissed(looked);
      const line = (id, i, was) => row({
        key: 'orph-' + id, cls: 'hhrow', lead: '<ha-icon icon="mdi:link-variant-off"></ha-icon>', title: `<b>${esc(this._nameOf(id))}</b> <small>${esc(id)}</small>`, sub: esc(T('hh_orphan_sub', { where: this._hhWhere(id) })),
        actions: [btn({ kind: 'text', act: 'hh-settings', icon: 'mdi:cog-outline', text: T('hh_settings'), data: { key: id } }), ...this._hhDisBtn('orphans', id, esc(this._nameOf(id)), was)],
        // (0.39.0b12: the way to it on the board is in the menu: with Dismiss it was a third button, and the page wasn't drawn at all)
        more: this._hhMoreBtn('orph-' + id, this._hhFns(id).slice(0, 1).map((l) => ({ act: 'go', icon: 'mdi:crosshairs-gps', text: T('prob_show'), data: { key: id, label: l } })), esc(this._nameOf(id))),
      });
      const body = (!looked.complete ? `<p class="hhbad" role="status">${esc(T('hh_orphan_incomplete', { what: missed || T('hh_missed_some') }))}</p>` : orphans.length ? `<h4 class="hhsub">${P('hh_orphan_n', orphans.length)}</h4>` + orphans.map((id, i) => line(id, i)).join('') : this._hhNone(T('hh_orphan_none')));
      // (0.34.0) blueprints nothing uses
      const bp = this._hh.res.blueprints || [];
      const bpLine = (b, i, was) => row({
        key: 'bp-' + b.dom + '-' + b.path, cls: 'hhrow', lead: '<ha-icon icon="mdi:file-document-outline"></ha-icon>', title: `<b>${esc(b.name)}</b> <small>${esc(b.path)}</small>`,
        sub: esc(b.dom === 'script' ? T('hh_bp_script') : T('hh_bp_auto')),
        actions: [btn({ kind: 'text', act: 'hh-bps', icon: 'mdi:open-in-new', text: T('hh_bp_open') }), ...this._hhDisBtn('blueprints', b, esc(b.name), was)],
      });
      const bpBody = (this._hh.res.bpMissed ? `<p class="hhbad" role="status">${T('hh_bp_missed')}</p>` : '') + (bp.length ? `<h4 class="hhsub">${P('hh_bp_title', bp.length)}</h4>` + bp.map((b, i) => bpLine(b, i)).join('') : '');
      return section({ key: 'orph', title: this._hhHead(T('hh_orphan_title'), orphans.length + bp.length, 'orph'), body: body + bpBody + fold({ key: 'orph-how', title: T('hh_what_checked'), body: evid(T('hh_orphan_note', { what: esc(what) })) }) + this._hhDisFold(['orphans', line], ['blueprints', bpLine]) });
    },
    // ---- configuration
    _hhConfigSec() {
      const { config, broken } = this._hh.res;
      const nm = (k) => esc(this._nameOf(k));
      const line = (x, i, was) => {
        const text = x.kind === 'not_loaded' ? T('hh_cfg_not_loaded', { name: nm(x.id) }) : x.kind === 'no_id' ? T('hh_cfg_no_id', { name: nm(x.id) })
          : T('hh_cfg_same_name', { n: x.ids.length, name: nm(x.id) });
        const sub = x.kind === 'same_name' ? esc(x.ids.join(', ')) : esc(`${x.id} · ${this._hhWhere(x.id)}`);
        const acts = x.kind === 'same_name' ? [] : [btn({ kind: 'text', act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('hh_open_ha'), data: { key: x.id } })];
        return row({ key: 'cfg-' + x.kind + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.kind === 'not_loaded' ? 'mdi:alert-circle' : 'mdi:file-cog-outline'}"></ha-icon>`, title: text, sub, actions: acts.concat(this._hhDisBtn('config', x, text, was)) });
      };
      // (0.39.0b11) as in a function's Problems: Replace… first where that puts it right, the way to each that names it in the menu
      const brk = (p, i, was) => { const what = this._probText(p), edits = p.by.map((k) => ({ act: 'hh-edit', icon: 'mdi:pencil-outline', text: T('prob_edit', { name: this._nameOf(k) }), data: { key: k } }));
        const all = (canReplace(p) ? [{ act: 'prob-replace', icon: 'mdi:swap-horizontal-bold', text: T('rep_btn'), data: { ref: p.ref, scope: 'home' }, label: T('hh_gone_rep_a', { id: p.ref }) }] : []).concat(edits);
        return row({
          key: 'brk-' + p.kind + '-' + p.ref, cls: 'hhrow', lead: '<ha-icon icon="mdi:alert-circle"></ha-icon>', title: what,
          sub: esc(T('hh_in_logic', { names: p.by.map((b) => this._nameOf(b)).join(', ') })),
          actions: all.slice(0, 1).map((x) => btn(Object.assign({ kind: 'text' }, x))).concat(this._hhDisBtn('broken', p, what, was)),
          more: this._hhMoreBtn('brk-' + p.kind + '-' + p.ref, all.slice(1), unhtml(what)),
        });
      };
      const n = config.length + broken.length, rows = config.map((x, i) => line(x, i)).concat(broken.map((p, i) => brk(p, i)));
      return section({ key: 'cfg', title: this._hhHead(T('hh_cfg_title'), n, 'cfg'), body: `<p class="vnote">${T('hh_cfg_note')}</p>` + this._hhRows(rows, T('hh_cfg_none'), this._hhMissLogic()) + this._hhDisFold(['config', line], ['broken', brk]) });
    },
    // ---- runs
    // (0.39.0) what the whole home's automations did in the past two weeks (the integration's days: days.py), and the
    // functions in which runs failed
    _hhActHtml() {
      this._actPrime(() => { if (this._page && this._page.page === 'health') this._hhDraw(); });
      const a = this._actOf(null);
      if (!a || !a.since) return '';
      const bad = this._data.functions.map((l) => ({ l, a: this._actOf(l) })).filter((x) => x.a && x.a.failed).sort((x, y) => y.a.failed - x.a.failed).slice(0, 3);
      return `<div class="hhact" data-key="act">${this._actSpark(null, 14, 168, 24)}<span class="hhactw">${esc(this._actWords(a))}${bad.length ? ` <span class="muted">${esc(T('act_failed_in', { list: bad.map((x) => `${this._fnName(x.l)} (${x.a.failed})`).join(', ') }))}</span>` : ''}</span></div>`;
    },
    _hhRunsSec() {
      const list = this._hh.res.runs, nm = (k) => esc(this._nameOf(k));
      const early = this._earlyHtml(), nE = this._earlyList().length;
      const line = (x, i, was) => {
        const text = x.kind === 'error' ? T('hh_runs_error', { name: nm(x.id), msg: esc(x.msg || T('hh_runs_no_msg')) })
          : x.kind === 'skipped' ? T('hh_runs_skipped', { name: nm(x.id), n: x.n, of: x.of }) : T('hh_runs_busy', { name: nm(x.id), n: x.n, secs: x.secs });
        return row({
          key: 'run-' + x.kind + '-' + x.id, cls: 'hhrow', lead: `<ha-icon icon="${x.kind === 'error' ? 'mdi:alert-circle' : x.kind === 'busy' ? 'mdi:speedometer' : 'mdi:skip-next-circle-outline'}"></ha-icon>`,
          title: (x.kind === 'error' && this._earlyFailed(x.id) ? text.replace(/([^.!?])$/, '$1.') : text) + (x.kind === 'error' && this._earlyFailed(x.id) ? ` <span class="warn">${this._earlyFailed(x.id)}</span>` : ''), sub: esc(this._hhWhere(x.id)),
          actions: [btn({ kind: 'text', act: 'hh-traces', icon: 'mdi:timeline-clock-outline', text: T('hh_traces'), data: { key: x.id } }), ...this._hhDisBtn('runs', x, text, was)],
        });
      };
      const { runsMissed, earlyMissed } = this._hh.res, missed = [runsMissed ? T('hh_runs_missed') : '', earlyMissed ? T('hh_early_missed') : ''].filter(Boolean).join(' ');
      const body = `<p class="vnote">${T('hh_runs_note')}</p>${this._hhActHtml()}` + this._hhRows((early ? [early] : []).concat(list.map((x, i) => line(x, i))), T('hh_runs_none'), missed) + this._hhDisFold(['runs', line]);
      return section({ key: 'runs', title: this._hhHead(T('hh_runs_title'), list.length + nE, 'runs'), body });
    },
    // ---- actions: Home Assistant's own pages, or the function (the page gives way first), each with the way back to its row
    _hhEdit(el, traces) {
      const key = el.dataset.key, from = this._goFromPage(el), n = (this._model && this._model.nodes.get(key)) || this._mkNode(key, 'outside');
      this._closeModal();
      // (0.37.0) Home Assistant's editor opens beside the function's board: the page gives way to it
      if (this._model) this._pageToBoard();
      if (!this._model) { const id = this._itemId(n); if (id) { this._goTo(`/config/${n.domain}/${traces ? 'trace' : 'edit'}/${encodeURIComponent(id)}`); return; } }
      if (traces) this._openTraces(n, from); else this._openItem(n, true, from);
    },
    _hhDash(path) {
      this._closeModal();
      this._goTo('/' + String(path || 'lovelace').replace(/^\/+/, ''));
    },
    _hhBlueprints() {
      this._closeModal();
      this._goTo('/config/blueprint/dashboard');
    },
    _hhSettings(key) {
      this._closeModal();
      this._moreInfo(key, 'settings');
    },
};
