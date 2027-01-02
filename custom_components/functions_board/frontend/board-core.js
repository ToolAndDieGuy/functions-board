import { actionMap, ago, applyChanges, Bench, Judge, BoardSync, btn, CAPTURE_KEY, cleanLayout, Clock, cssColor, Drafts, Drawer, EditorWatch, errText, esc, helpBtn, HomeSnapshots, humanize, identify, isRule, isWrite, JobCache, labelsGone, LANG, layRun, Link, morph, OFF_LIMIT, Offload, P, REC_IDLE_MS, Recorder, regSig, RENDER_SECS, routeRun, SAME_ORIGIN, setDomains, setLang, Store, STORE, STYLE, T, uid, VER_OK_ACTS, VERSION, WARM_MS, Writer, setTimes, timeText, workedFor } from './lib/index.js';

let REG = null;
// what the script domain does itself: every other action of it is a script's own
const SCRIPT_ACTS = new Set(['turn_on', 'turn_off', 'toggle', 'reload']);
// how long the board's start waits for what it can do without at first (what is paused, whether snapshots are kept)
const START_WAIT_MS = 1500;
// what of a registry entry says which targets reach it (Home Assistant leaves out the hidden and those of a category)
const REACHES = new Set(['labels', 'area_id', 'device_id', 'disabled_by', 'hidden_by', 'entity_category']);

export class FunctionsBoard extends HTMLElement {
    /* ======================================================================================================
       part: core: what every part shares: start and stop, data and sync, the registries, opening a function, the
       board's modes (a version tab, the sandbox, a run lit on the board, an arrow being drawn), the drawer, menus and
       dialogs, the lenses, the actions (_actionTables), and the shared state itself (_init). What is done with it is in
       the parts beside it: pages, model, layout, drawing, frames, onoff, view, items, undo, removal, groups
       ====================================================================================================== */
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._init();
      this._flushNow = () => { if (document.visibilityState === 'visible') return; this._flushSave(); this._drafts.flush(); };
      this._winKeyFn = (e) => this._winKey(e);
    }
    // the state of a fresh page; _relang starts from it again
    _init() {
      this._data = null; this._model = null;
      this._labels = []; this._ents = []; this._devs = [];
      this._entMap = new Map(); this._devMap = new Map(); this._labelMap = new Map(); this._regIdMap = new Map();
      this._view = { x: 40, y: 40, k: 1 };
      this._sel = null; this._focus = null; this._focusEdges = new Set(); this._els = new Map();
      this._drag = null; this._pointers = new Map(); this._live = new Map(); this._prev = new Map();
      this._capture = null; this._runs = []; this._errKeys = new Set();
      this._unsubs = []; this._clock = new Clock(); this._token = 0;
      // every call to Home Assistant (0.10.0): through the link, which orders, times and reports them (the only
      // place the board reaches this._hass's own calls)
      this._ha = new Link({
        ws: (m) => this._hass.callWS(m),
        api: (method, path, body) => this._hass.callApi(method, path, body),
        service: (domain, service, data, target) => this._hass.callService(domain, service, data, target),
        sub: (m, cb) => this._hass.connection.subscribeMessage(cb, m),
        ready: (cb) => { const c = this._hass.connection, f = () => cb(); c.addEventListener('ready', f); return () => c.removeEventListener('ready', f); },
      }, { clock: this._clock, report: (e) => console.warn(`Functions Board: ${e.kind} ${e.what} failed (${e.code}): ${e.message}`) });
      // every change to Home Assistant (0.22.0): through the write gateway, which checks the mode, runs what runs
      // before a write and marks what the board holds stale (_ws, _api and _svc refuse a write)
      // snapshots of the whole home (0.22.0): one on opening the board, and one before the first write of a session
      // (the gateway's hook: the write waits for it, and doesn't happen without it)
      this._snapOK = false; this._snapOpened = false; this._snapState = 'no';
      // the board's own data, kept and shared (0.22.0): every write of it through BoardSync
      this._sync = new BoardSync(this._ha, { key: STORE, client: () => this._client(), wrote: () => this._snaps && this._snaps.heard() });
      this._snaps = new HomeSnapshots(this._ha, { ok: () => this._snapOK, state: () => this._snapState, probe: () => this._snapProbe(),
        where: () => (this._data && this._data.ui.current && !this._page ? this._fnName(this._data.ui.current) : '') });
      this._w = new Writer(this._ha, { clock: this._clock, off: () => (this._setUp ? '' : T('eng_not_set_up')), changed: (keys) => keys.forEach((k) => this._store && this._store.changed(k)), onWrite: (phase, what) => this._ew.saved(phase, what), before: (what) => this._beforeWrite(what) });
      // the side drawer (0.24.0, lib/drawer.js): one thing open in it, each mode's leaving in one place; and Home
      // Assistant's editor watched while the board has it open, for Undo (1c, 0.23.0)
      // (0.37.0, the rebuild's fifth phase) a big function's layout and its arrows' routes are worked out off the
      // page's thread, and every layout and set of routes is kept by what it was worked out from (lib/laywork.js,
      // lib/offload.js). The worker is the board's own module beside this one; it is given plain data and reaches nothing.
      this._lays = new JobCache(8); this._ways = new JobCache(6);
      this._layFlight = new Map(); this._routeWant = null; this._offMode = 'auto';
      this._off = new Offload({
        make: () => new Worker(new URL('./lib/layworker.js', import.meta.url), { type: 'module' }),
        local: (kind, job) => (kind === 'lay' ? layRun(job) : routeRun(job)),
        onError: (e) => console.warn('Functions Board: the layout worker can\'t be used here; big functions are laid out on the page', (e && e.message) || e),
        // (0.37.3, N34) a job unanswered this long fails (reported, and laid out on the page from then on)
        limit: OFF_LIMIT, after: (ms, fn) => this._clock.limit(ms, fn),
      });
      // (0.39.0b16) the sandbox is Home Assistant's own core, run by the integration in a process of its own (lib/sandbox/bench.js)
      this._bench = new Bench({ ask: (m) => this._ws(Object.assign({ type: 'functions_board/bench' }, m), { timeout: 180000 }), states: () => this._hass.states });
      // (0.39.2) what is edited and not deployed yet, kept by the integration (lib/drafts.js; Edit's: ui/tune/deploy.js)
      this._drafts = new Drafts({ ask: (m) => this._ws(m), on: () => this._storeMode === 'shared', after: (name, ms, fn) => this._clock.after(name, ms, fn), client: () => this._client(), changed: (keys) => this._draftMoved(keys),
        theirs: (l) => this._toast(T('dft_theirs', { name: l.map((d) => d.name).join(', ') })), full: (d) => this._toast(T('dft_full', { name: d.name })) });
      // ... and what came of a scenario is the judge's to say, for every screen that asks (lib/sandbox/judge.js)
      this._judge = new Judge({ rules: (label) => ({ list: this._fnRules(label), cut: this._fnRulesCut(label) }), mark: (label) => this._checkWith(label), read: (...a) => this._checksWith(...a) });
      this._dw = new Drawer({ show: () => { this._lensDraw(); this._inspWidth(); }, onError: (e, mode) => console.warn(`Functions Board: leaving the ${mode} drawer failed`, e) })
        .mode('frame', {
          leave: (st, next) => {
            // the editor watch ends, unless the same item's editor opens again; whatever was saved there shows at once
            if (st.edKey && !(next && next.mode === 'frame' && next.edKey === st.edKey)) this._ew.finish(st.edKey);
            this._configChanged();
          },
        });
      this._ew = new EditorWatch({
        read: (dom, id) => this._readStoredConfig(dom, id),
        save: (dom, id, cfg) => this._w.saveConfig(dom, id, cfg),
        allowed: () => this._setUp && !this._ver,
        snapshot: (dom) => { if (this._snapOK) this._ha.soft(this._snaps.beforeWrite({ kind: dom + '.edit' }), 'a snapshot before editing in Home Assistant', null); },
        record: (r) => {
          const rec = this._rec();
          rec.note({ undo: r.undo, redo: r.redo, check: r.check });
          this._keep(rec, { label: r.label, text: T('edit', { name: r.name }) });
          const step = this._undoStack[this._undoStack.length - 1];
          return { live: () => this._undoStack.includes(step), top: () => this._undoStack[this._undoStack.length - 1] === step, drop: () => this._historyDrop(step), amend: () => this._historyAmend() };
        },
      });
      this._haConn = {
        subscribeMessage: (cb, m, o) => this._ha.sub(m, cb, o),
        subscribeEvents: (cb, type, o) => this._ha.sub({ type: 'subscribe_events', event_type: type }, cb, o),
        onReady: (cb) => this._ha.ready(cb),
      }; this._booting = false;
      this._toastActs = [];
      // what the board knows of Home Assistant, each fact with the time it was asked (0.10.0): the registries ('reg'),
      // configs ('cfg:<entity id>'), and the time of the shared board data ('data')
      this._store = new Store((key) => (key === 'reg' ? this._fetchRegistries() : key.startsWith('cfg:') ? this._readConfig(key.slice(4)) : key.startsWith('dtrig:') ? this._readDevTrig(key.slice(6)) : key.startsWith('zw:') ? this._readZw(key.slice(3)) : Promise.reject(new Error('the store has no way to read ' + key))));
      this._undoStack = []; this._redoStack = [];
      // (0.37.1) the change sets made and not yet an undo step (_rec, _keep, _recSweep)
      this._recs = new Set();
      this._tgt = new Map(); this._src = new Map();
      // developer tools (Phase 9): simulated states, trigger watches, check results, monitors, the debugger
      this._sim = new Map(); this._simAt = new Map(); this._cond = new Map(); this._liveE = new Map();
      this._testOk = false; this._lit = null; this._navGen = 0; this._selFrame = null; this._frameAlone = false;
      // each part's own state, and what ends when the drawer leaves one of its modes
      this._plugs().forEach((g) => {
        if (g.state) g.state();
        Object.entries(g.leave || {}).forEach(([mode, leave]) => this._dw.mode(mode, { leave }));
      });
    }
    // Every part's plug (0.37.0), made once for this board. A part's plug() (in its own ui/<part>.js; ui/mix.js
    // collects them as the parts are mixed in) returns any of:
    //   state    () => its own state, made when the board starts and again when the language changes
    //   actions  what its buttons do: a data-act name to its handler (see _actionTables)
    //   change, input  (t) => a field changed, or was typed into: true when it was this part's
    //   leave    { mode: (state, next) => … } what ends when the drawer leaves a mode
    //   pages    { name: { draw, title, left, drawer, find } } its pages (left: what stops when it's left; drawer: it uses the drawer;
    //            find(item): the row of it that is meant, for whoever goes there; left out, the row with that data-key)
    //   places   { name: { mode, open, find, note } } its panels, for whoever goes to one (ui/go.js): the drawer's mode, open(place),
    //            find(item): what in it is meant, an element, or null; and note(el): the way back to it, for what is pressed in it
    // Core asks these and never names a part for them, so a new part is its own file, its line where the parts are
    // mixed in (functions-board.js) and its entry in the map (lib/registry.js).
    _plugs() { return this._plugList || (this._plugList = (this.constructor.plugs || []).map(([part, make]) => Object.assign({ part }, make.call(this)))); }
    _pageOf(name) { const g = this._plugs().find((x) => x.pages && x.pages[name]); return g ? g.pages[name] : null; }
    // a panel somebody can go to, by its name (ui/go.js)
    _placeOf(name) { const g = this._plugs().find((x) => x.places && x.places[name]); return g ? g.places[name] : null; }
    // the panel that is open, as one somebody can go to and come back to: [its name, its place]; null when it is none
    _placeNow() { const st = this._dw.state, all = st ? this._plugs().flatMap((g) => Object.entries(g.places || {})) : []; return all.find(([, p]) => p.note && p.mode === st.mode) || null; }
    // what draws a page into the page host, by its name; none: the board has no such page (yet)
    _pageDraw(name) { const pg = this._pageOf(name); return pg ? pg.draw : null; }
    _pageTitle(name) { const pg = this._pageOf(name); return pg ? pg.title() : null; }
    // what a page stops when it's left, as closing its dialog did (Home health's running check, after the function in hand)
    _pageLeft(name) { const pg = this._pageOf(name); if (pg && pg.left) pg.left(); }
    _pageSync(top) {
      const on = !!this._page, $ = this._$;
      $.board.classList.toggle('onpage', on);
      $.vp.inert = on;
      $.drawer.inert = on && !this._pageOf(this._page.page).drawer;
      $.page.hidden = !on;
      if (on) { if (top) this._put($.page, ''); this._pageDraw(this._page.page)(); if (top) $.page.scrollTop = 0; } else this._put($.page, '');
      this._renderHeader();
      this._renderList();
    }
    // the page showing drawn again from what's held now (the list was: counts and names may have changed)
    _pageRefresh() { if (this._page && !this._$.page.hidden) this._pageDraw(this._page.page)(); }
    // the user picked another language (4.9): stop what runs, save what is pending, and build the page again
    // as on a fresh visit. What Home Assistant set and Undo's steps stay; everything else starts over.
    _relang() {
      this._flushSave(); this._unsubscribe(); this._listen(false);
      if (this._twClosed) this._twClosed();
      if (this._ro) this._ro.disconnect();
      this._clock.stop();
      // (0.38.0rc25) nor does anything still waiting for Home Assistant's answer go on in the new start
      this._ha.close();
      // (0.37.1b5) the layout worker too: dropped without being stopped, it ran on beside the new one
      if (this._off) this._off.stop();
      const keep = new Set(['_hass', '_config', '_panelObj', '_route', '_narrow', '_isPanel', '_layoutMode',
        '_flushNow', '_winKeyFn', '_rootOn']);
      const undo = this._undoStack, redo = this._redoStack;
      Object.keys(this).forEach((k) => { if (k.startsWith('_') && !keep.has(k)) delete this[k]; });
      this._init();
      this._undoStack = undo; this._redoStack = redo;
    }

    setConfig(config) { this._config = config || {}; }
    getCardSize() { return 12; }
    static getStubConfig() { return {}; }

    set hass(hass) {
      this._hass = hass;
      setLang(hass.language); setTimes(hass);
      // the user picked another language in their profile: start the page again in it (4.9)
      // (0.38.0rc25) never in the middle of an action: it is done first, and the next word from Home Assistant does this
      if (this._$ && this._lang !== LANG && !this._booting && !this._acting) this._relang();
      if (!this._$) this._build();
      // light or dark as Home Assistant is, from the first page on (0.21.0: it waited for a function's arrows, so the
      // welcome, the list and the first Import were drawn with dark mode's colors on a light page)
      const light = !(hass.themes && hass.themes.darkMode);
      this._$.board.classList.toggle('light', light);
      this._$.modal.classList.toggle('light', light);
      if (hass.user && !hass.user.is_admin) { this._renderNoAdmin(); return; }
      if (!this._data) { if (!this._booting && !this._clock.has('boot')) this._boot(); return; }
      this._clock.once('states', 1000, () => { this._cfgLate(); this._parkedFollow(); this._refreshStates(); });
      this._clock.once('probscan', 60000, () => this._scanProblems());
      // (0.37.1b2) Home Assistant done starting: the counts again at once (while it starts, there are none)
      const run = this._haRunning();
      if (run && this._wasRunning === false) this._clock.once('probscan0', 2000, () => this._scanProblems());
      this._wasRunning = run;
    }
    // (0.37.1b2) whether Home Assistant has finished starting. Until then, integrations still being set up have no
    // entities and no actions yet, and every function using them counted "isn't loaded" and "doesn't exist" (Home
    // showed a function with 15 problems after a restart, gone when it was opened)
    _haRunning() { const st = this._hass && this._hass.config && this._hass.config.state; return !st || st === 'RUNNING'; }
    get hass() { return this._hass; }
    // set by Home Assistant when this runs as the integration's sidebar page
    set panel(p) { this._panelObj = p; this._applyMode(); }
    get panel() { return this._panelObj; }
    set narrow(v) { this._narrow = !!v; this._applyMode(); }
    get narrow() { return this._narrow; }
    // in the sidebar page each function has its own address, /functions/<label id>, so Back and links work (4.2)
    set route(r) { this._route = r; if (this._data && !this._booting && this._mode() === 'panel') this._followRoute(); }
    get route() { return this._route; }
    // set by Home Assistant when this runs as a dashboard card
    set isPanel(v) { this._isPanel = !!v; this._applyMode(); }
    get isPanel() { return this._isPanel; }
    set layout(v) { this._layoutMode = v; this._applyMode(); }
    get layout() { return this._layoutMode; }
    getGridOptions() { return { columns: 'full' }; }
    _mode() { return this._panelObj ? 'panel' : (this._isPanel || this._layoutMode === 'panel') ? 'view' : 'card'; }
    _applyMode() {
      if (!this._$) return;
      const b = this._$.board, mode = this._mode();
      ['m-panel', 'm-view', 'm-card'].forEach((c) => b.classList.toggle(c, c === 'm-' + mode));
      b.classList.toggle('narrow', !!this._narrow);
      const hint = this._$.cardhint;
      if (hint) hint.hidden = mode !== 'card' || !!(this._data && this._data.ui.hintOff);
    }
    _renderNoAdmin() {
      if (this._noAdmin) return;
      this._noAdmin = true;
      this._$.board.innerHTML = `<div class="noadmin"><ha-icon icon="mdi:shield-account-outline"></ha-icon><b>${T('the_functions_board_needs_an')}</b><span>${T('it_reads_automation_and_script')}</span></div>`;
    }

    connectedCallback() {
      this._clock.start();
      if (this._data) {
        this._subscribe();
        // back on the page: the open function's monitors listen again, and an open debugger records again
        if (this._model) { this._startMonitors(); this._afterOpen(this._model.label); }
        this._dbgResume();
        this._resumeCapture();
        // and what changed while it was away
        this._catchUp();
      }
      if (this._ro && this._$) this._watchSizes();
      window.addEventListener('pagehide', this._flushNow);
      document.addEventListener('visibilitychange', this._flushNow);
      window.addEventListener('keydown', this._winKeyFn);
    }
    disconnectedCallback() {
      window.removeEventListener('keydown', this._winKeyFn);
      // Home Assistant removes the page when another sidebar entry opens: stop everything that keeps running
      this._unsubscribe(); this._listen(false);
      // (the worker with them: what it was asked is asked again when the board is back)
      this._off.stop(); this._layFlight.clear(); this._routeWant = null;
      if (this._ro) this._ro.disconnect();
      window.removeEventListener('pagehide', this._flushNow);
      document.removeEventListener('visibilitychange', this._flushNow);
      this._flushSave();
      if (this._twClosed) this._twClosed();
      // and nothing it set runs while it's away (0.10.0): the clock starts again when it's back
      this._clock.stop();
    }

    /* ---------- small utilities ---------- */
    // to Home Assistant, through the link: a websocket message, a REST call, a service (o: { optional: '<why its
    // failure is expected>', fallback, timeout })
    _ws(msg, o) { this._readOnly({ ws: msg }); return this._ha.ask(msg, o); }
    // a view's HTML put on the page by updating what's there (0.10.0, morph() in the library section): what has
    // focus, a scrolled place and the elements still there stay
    _put(el, html) { morph(el, html); if (html.includes('data-since="')) this._workedOn(); }
    // (0.39.3) what is being worked on says for how long already (lib/kit.js: working), for as long as any of it is in sight
    _workedOn() {
      if (this._clock.has('working')) return;
      this._clock.every('working', 1000, () => {
        const l = [...this.shadowRoot.querySelectorAll('[data-since]')].filter((x) => x.offsetParent);
        if (!l.length) this._clock.cancel('working');
        l.forEach((x) => { x.textContent = workedFor(+x.dataset.since); });
      });
    }
    _api(method, path, body, o) { this._readOnly({ api: [method, path, body] }); return this._ha.api(method, path, body, o); }
    // (0.22.0: _ws, _api and _svc only ask; a change goes through the write gateway, this._w)
    // a change set for an undo step (0.22.0): every write made through it recorded with what was there before
    // a change set (lib/recorder.js). (0.37.1, N29) Each one made is remembered until it is an undo step (_keep), so
    // none that holds a write can be dropped on the way: see _recSweep
    _rec() {
      const rec = new Recorder(this._w, this._ha, { state: (id) => (this._hass ? this._hass.states[id] : null), pause: (ms) => this._clock.pause(ms) });
      this._recs.add(rec);
      this._clock.after('rec-sweep', REC_IDLE_MS + 500, () => this._recSweep());
      return rec;
    }
    // (0.37.1, N29) The one way a change set becomes an undo step: whenever it holds anything, whatever happened after
    // (a later write that failed, an answer that never came). Call it where the work ends, also when it ends in an
    // error: `try { … } finally { this._keep(rec, …) }`. False: it held nothing, so there is nothing to undo.
    // Before, each caller recorded its step once everything had gone well, and a write made before the one that
    // failed (or the one write whose answer was lost) had no Undo.
    _keep(rec, def) {
      this._recs.delete(rec);
      if (!rec.steps.length) return false;
      const step = rec.step(def), at = rec.lost ? this._undoStack.indexOf(rec.lost) : -1;
      // (the net got there first, its caller still at work: the caller's own step, with its words, takes that place)
      if (at >= 0) { this._undoStack[at] = step; this._renderUndo(); } else this._history(step);
      rec.lost = null;
      // (0.37.1, a third review: 02) the step itself, so a message's Undo can be bound to it (_undoThis)
      return step;
    }
    // (0.37.1, a third review: 02) a message's Undo: this step, only while it is the last change; otherwise nothing is
    // undone (it undid whatever was last, another change altogether) and that is said
    // (0.38.0rc20) ... and the Undo button of a message about the change just made: the step on top as the message
    // is made, so it never undoes a change that came after (some thirty messages called _undo(), whatever was last)
    _undoLast() { const step = this._undoStack[this._undoStack.length - 1]; return () => this._undoThis(step); }
    _undoThis(step) {
      if (step && this._undoStack[this._undoStack.length - 1] === step) return this._undo();
      this._toast(T('undo_not_last'));
      return undefined;
    }
    // ... and the net under it: a change set that holds a write, has none in hand, has been left for REC_IDLE_MS and
    // was never made a step is made one here, under plain words, and said. Nothing the board changed is without Undo
    // because some caller forgot, or threw, on its way to _keep.
    // (0.37.1b2) Not while an action is still at work: its change set is in its hands, between two writes (a new
    // helper waited for while Home Assistant registers it took past REC_IDLE_MS, and said "stopped part way")
    _recSweep(now = Date.now()) {
      if (this._acting > 0) { this._clock.after('rec-sweep', REC_IDLE_MS, () => this._recSweep()); return; }
      for (const rec of [...this._recs]) {
        if (rec.stepped) { this._recs.delete(rec); continue; }
        if (rec.busy || now - rec.at < REC_IDLE_MS) continue;
        if (!rec.steps.length) { if (now - rec.at > 10 * REC_IDLE_MS) this._recs.delete(rec); continue; }
        this._recs.delete(rec);
        rec.lost = rec.step({ label: this._data.ui.current || null, text: T('undo_unfinished') });
        this._history(rec.lost);
        this._toast(T('undo_unfinished_said'), [{ text: T('undo'), fn: this._undoLast() }]);
      }
      if (this._recs.size) this._clock.after('rec-sweep', REC_IDLE_MS, () => this._recSweep());
    }
    // (0.37.1, N01, N35) Who a saved item is now (lib/identity.js): by its domain, platform and unique id; its
    // entity id only when it has no identity to go by. k: the entity id it had; it: { dom, id, yaml } as a version
    // keeps it. _liveOf is the entity id it has now, or null: gone, or what has its old id is another thing.
    _identOf(k, it) {
      return identify({ key: k, dom: it && it.dom, id: it && it.id, yaml: !!(it && it.yaml) }, this._ents || [], (id) => !!(this._hass.states[id] || this._entMap.has(id)));
    }
    _liveOf(k, it) {
      const r = this._identOf(k, it);
      return r.state === 'same' || r.state === 'renamed' || r.state === 'byname' ? r.id : null;
    }
    // (0.37.1, N09) a recovery point before a batch that deletes or rewrites many things: a snapshot of now, unless
    // the newest this board took is of now. Answers the words for the message afterwards ("A snapshot from 11:52
    // holds how things were"), '' where this Home Assistant keeps no snapshots; throws when none could be taken.
    // ... said in the confirmation of such a batch, where snapshots are kept
    _snapFreshNote() { return this._snapState === 'no' ? '' : `<p class="hint snapfirst">${T('snap_fresh_note')}</p>`; }
    async _snapFresh(cause) {
      const sn = await this._snaps.fresh(cause);
      this._snapAt = sn;
      if (!sn) return '';
      return T('snap_fresh_said', { when: timeText(+new Date(sn.at), { secs: false }) });
    }
    _readOnly(call) {
      if (!isWrite(call)) return;
      const e = Object.assign(new Error('a change to Home Assistant made past the write gateway: ' + JSON.stringify(call).slice(0, 120)), { code: 'not_through_gateway' });
      this._ha.report('write', 'gateway', e);
      throw e;
    }
    // the board's own data (0.22.0: through BoardSync, this._sync): read, moved on from older layouts, and the store
    // mode and the integration's options as they are
    async _loadData() {
      const asked = this._store.stamp();
      this._store.put('data', true, asked);
      const r = await this._sync.load();
      this._storeMode = this._sync.mode;
      this._setUp = r.setUp;
      this._migrated = r.migrated;
      if (this._storeMode === 'shared') {
        // (0.38.0rc25) neither keeps the functions waiting for long: an answer that takes its time is taken in when it
        // comes (what is paused then shows; a write asks about snapshots again)
        const rest = Promise.all([this._snapProbe(), this._pausesRead()]);
        if (!(await Promise.race([rest.then(() => true), this._clock.sleep(START_WAIT_MS).then(() => false)]))) rest.then(() => { if (this._data && this._$) { this._renderPause(); this._renderList(); } });
      }
      return r.data;
    }
    // (0.22.0: an integration that keeps snapshots answers this) (0.36.2, D31) one that doesn't know the question keeps
    // none ('no'); a question that failed another way is 'unknown', asked again before a write, which waits for it
    async _snapProbe() {
      if (this._storeMode !== 'shared') { this._snapState = 'no'; this._snapOK = false; return 'no'; }
      let st = 'unknown';
      try {
        const sn = await this._ws({ type: 'functions_board/snapshots' }, { optional: 'integrations before 0.22.0 keep no snapshots' });
        st = sn && Array.isArray(sn.snapshots) ? 'yes' : 'unknown';
      } catch (e) { st = e && e.code === 'unknown_command' ? 'no' : 'unknown'; }
      this._snapState = st; this._snapOK = st === 'yes';
      return st;
    }
    _client() { if (!this._cid) this._cid = uid() + uid(); return this._cid; }
    _viewKey(label) { return label + '|' + this._mode() + (this._compact ? '|narrow' : ''); }
    _viewFor(label) {
      // pan and zoom are per person and per board size (sidebar page, dashboard card, phone);
      // layouts from v0.2 kept one wide-screen view in the shared layout
      const u = this._data.ui, old = this._data.layouts[label] && this._data.layouts[label].view;
      return (u.views && u.views[this._viewKey(label)]) || (!this._compact && this._mode() !== 'card' && old) || null;
    }
    _layout(label) {
      if (this._ver && this._ver.label === label) return this._ver.layout;
      const all = this._data.layouts;
      if (!all[label]) all[label] = { nodes: {}, frames: [], notes: [], view: null, categories: null };
      const L = all[label];
      L.nodes = L.nodes || {}; L.frames = L.frames || []; L.notes = L.notes || [];
      return L;
    }
    _known(x) {
      if (this._hass.states[x] || this._entMap.has(x)) return x;
      return this._regIdMap.get(x) || null;
    }
    // acts: [{ text, fn }] buttons such as Undo or Go there; a toast with buttons stays up longer. keep: a name, for a
    // toast that stays until _toastOff(name) (or another toast takes its place)
    _toast(msg, acts, keep) {
      const t = this._$.toast;
      this._toastActs = acts || [];
      this._toastKeep = keep || null;
      t.innerHTML = `<span>${esc(msg)}</span>` + this._toastActs.map((a, i) => `<button data-act="toast-act" data-i="${i}">${esc(a.text)}</button>`).join('');
      t.hidden = false;
      this._toastPlace();
      if (keep) this._clock.cancel('toast');
      else this._clock.after('toast', this._toastActs.length ? 9000 : 4500, () => { t.hidden = true; this._toastActs = []; this._staleShow(); });
    }
    // (0.39.0b10) one place for what is said: over what a panel leaves of the board (over the panel where that is all there is), above
    // whatever is at the bottom there: a panel's foot, the bar of a run's steps, the zoom's buttons. It lay over the foot and the bar
    _toastPlace() {
      const t = this._$ && this._$.toast, d = this._$ && this._$.drawer;
      if (!t || t.hidden) return;
      const R = this._$.stage.getBoundingClientRect(), open = !d.hidden && !!this._dw.state, side = open && !this._compact && d.offsetWidth < R.width - 320 ? d.offsetWidth : 0, room = R.width - side;
      t.style.left = room / 2 + 'px'; t.style.maxWidth = Math.min(560, room - 24) + 'px';
      const T0 = t.getBoundingClientRect(), under = (open && !side ? [d.querySelector('.dft')] : this._page ? [this._$.page.querySelector('.dft')] : [this._$.litbar, this._$.vp.querySelector('.zoom'), this._$.legend.querySelector('.lg') ? null : this._$.legend])
        .map((e) => (e && !e.hidden ? e.getBoundingClientRect() : null)).filter((r) => r && r.width && r.height && r.left < T0.right && r.right > T0.left);
      t.style.bottom = Math.round(R.bottom - Math.min(R.bottom, ...under.map((r) => r.top)) + 12) + 'px';
    }
    // (0.36.9, S1) a page older than the integration (left open across an update and restart): said until it's
    // reloaded, and back after any other message. Before, only the console said so, and only for an old dashboard card
    _staleCheck() {
      const v = this._sync.version;
      this._staleV = v && v !== VERSION ? v : null;
      this._staleShow();
    }
    _staleShow() {
      if (!this._staleV || this._toastKeep) return;  // (a message kept on purpose, this one included, stays)
      this._toast(T('stale_page', { v: this._staleV, mine: VERSION }), [{ text: T('stale_reload'), fn: () => location.reload() }], 'stale');
    }
    _toastOff(keep) { if (this._toastKeep === keep) { this._toastKeep = null; this._$.toast.hidden = true; this._staleShow(); } }
    // a file made here, saved on this device by the browser: a link to it, clicked, then let go. Nothing is sent anywhere. (One way to:
    // four parts each had their own, 0.39.0b10; a name with a day in it: dayKey(), the day as it is where the person is)
    _saveFile(name, text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/yaml' }));
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
    }
    // the write gateway's hook (0.22.1): the first write waits for a snapshot of the home; if that takes a moment, the
    // board says so until it's done
    async _beforeWrite(what) {
      const p = this._snaps.beforeWrite(what);
      let done = false;
      this._clock.after('snap-wait', 300, () => { if (!done) this._toast(T('snap_wait'), null, 'snap'); });
      try { return await p; } finally { done = true; this._clock.cancel('snap-wait'); this._toastOff('snap'); }
    }
    _fatal(e, again) {
      console[again ? 'warn' : 'error']('functions-board', e);
      this._$.empty.hidden = false;
      this._$.empty.innerHTML = `<div><b>${T('the_functions_board_couldn_t')}</b><br>${esc(errText(e))}${again ? '<br>' + T('boot_again') : ''}</div>`;
    }
    _twoStep(el, text, fn) {
      // (what it starts is handed back, so the button is busy until it is done: _onClick)
      // (0.38.1) one wait for each asking: answered, the last one's went on, and took the next question back early
      if (el._asked) this._clock.cancel(el._asked);
      if (el.dataset.confirm) { delete el.dataset.confirm; el.innerHTML = el._orig; return fn(); }
      el.style.setProperty('--ask-w', el.offsetWidth + 'px'); el.dataset.confirm = '1'; el._orig = el.innerHTML; el.innerHTML = `<span>${esc(text)}</span>`;
      el._asked = this._clock.after(null, 4000, () => { if (el.dataset.confirm) { delete el.dataset.confirm; el.innerHTML = el._orig; } });
      return undefined;
    }

    /* ---------- skeleton ---------- */
    _build() {
      const r = this.shadowRoot;
      this._lang = LANG;
      r.innerHTML = `<style>${STYLE}</style>
<div class="board">
  <aside class="list"></aside>
  <div class="scrim" data-act="togglelist"></div>
  <section class="main">
    <header class="bar">
      <button class="ib hamenu" data-act="hamenu" title="${T('home_assistant_menu')}"><ha-icon icon="mdi:menu"></ha-icon></button>
      <button class="ib" data-act="togglelist" title="${T('show_or_hide_the_list')}"><ha-icon icon="mdi:format-list-bulleted"></ha-icon></button>
      <button class="ib palb" data-act="pal-open" aria-haspopup="dialog" title="${T('pal_t')}"><ha-icon icon="mdi:magnify"></ha-icon></button>
      <div class="title"></div>
      <div class="barx">
        <div class="viewsw" hidden></div>
        <div class="urtop" role="group" aria-label="${T('undo_redo_group')}"></div>
      </div>
      <div class="tools" role="toolbar" aria-label="${T('function_tools')}">
        <button class="addbtn" data-act="add-menu" title="${T('add_menu_t')}" aria-haspopup="menu"><ha-icon icon="mdi:plus"></ha-icon><span>${T('add_menu')}</span></button>
        <span class="sep"></span>
        <button class="ib" data-act="undo" title="${T('undo')}" disabled><ha-icon icon="mdi:undo"></ha-icon><span>${T('undo')}</span></button>
        <button class="ib" data-act="redo" title="${T('redo')}" disabled><ha-icon icon="mdi:redo"></ha-icon><span>${T('redo')}</span></button>
        <button class="sec" data-act="layout-menu" title="${T('layout_menu_t')}" aria-haspopup="menu"><ha-icon icon="mdi:view-dashboard-edit-outline"></ha-icon><span>${T('layout_menu')}</span></button>
        <span class="sep"></span>
        <span class="lenses" role="group" aria-label="${T('lens_a')}">
          <button class="sec lens on" data-act="lens" data-v="now" aria-pressed="true" title="${T('lens_now_t')}"><ha-icon icon="mdi:eye-outline"></ha-icon><span>${T('lens_now')}</span></button>
          <button class="sec lens" data-act="lens" data-v="history" aria-pressed="false" title="${T('lens_history_t')}"><ha-icon icon="mdi:timeline-clock-outline"></ha-icon><span>${T('lens_history')}</span></button>
          <button class="sec lens" data-act="lens" data-v="sandbox" aria-pressed="false" title="${T('sbx_button_t')}"><ha-icon icon="mdi:flask-outline"></ha-icon><span>${T('sbx_button')}</span></button>
          <button class="sec lens vonly" data-act="lens" data-v="versions" aria-pressed="false" title="${T('ver_button_t')}"><ha-icon icon="mdi:history"></ha-icon><span>${T('ver_button')}</span></button>
        </span>
        <span class="sep"></span>
        <button class="sec" data-act="fn-tune" title="${T('tune_fn_btn_t')}"><ha-icon icon="mdi:tune-variant"></ha-icon><span>${T('tune_btn')}</span></button>
        <button data-act="pause" class="pause sec" hidden></button>
      </div>
    </header>
    <div class="dftbar" role="region" aria-label="${T('dft_a')}" hidden></div>
    <div class="stage">
    <div class="vp">
      <div class="world"><div class="frames"></div><div class="trays"></div><svg class="edges" aria-hidden="true"></svg><svg class="flowx" aria-hidden="true"></svg><div class="nodes" role="group" aria-label="${T('boxes_arrow_keys_follow_the')}"></div><div class="flow"></div><div class="notes"></div><svg class="links" aria-hidden="true"></svg></div>
      <div class="outline" data-act="ol-bg" hidden></div>
      <div class="empty" hidden></div>
      <div class="cardhint" hidden><ha-icon icon="mdi:information-outline"></ha-icon><span>${T('this_card_works_best_in')}</span><button data-act="hint-x" title="${T('dismiss')}">&times;</button></div>
      <div class="frameov" hidden></div>
      <div class="framebar" role="toolbar" aria-label="${T('frame_actions')}" hidden></div>
      <div class="lh" hidden title="${T('drag_onto_another_box_to')}"></div>
      <div class="edgebar" hidden></div>
      <div class="zoom"><button data-act="zoomout" title="${T('zoom_out')}">&minus;</button><button data-act="fit" title="${T('fit_everything')}"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button><button data-act="fit-sel" title="${T('fit_sel')}" hidden><ha-icon icon="mdi:image-filter-center-focus"></ha-icon></button><button data-act="zoomin" title="${T('zoom_in')}">+</button></div>
      <div class="legend"></div>
      <div class="loading" hidden>${T('reading_configs')}</div>
      <div class="vtabs" hidden></div>
      <div class="secbar" role="navigation" aria-label="${T('sec_view_nav')}" hidden></div>
      <div class="sbxpill" hidden><ha-icon icon="mdi:flask-outline"></ha-icon>${T('sbx_pill')}</div>
      <div class="litbar" hidden></div>
      <div class="ttip" hidden></div>
    </div>
    <div class="drawer" hidden></div>
    <button type="button" class="shgrip" data-act="sheet-size" aria-expanded="false" hidden><i></i></button>
    <div class="page" hidden></div>
    <div class="toast" role="status" aria-live="polite" hidden></div>
    </div>
  </section>
  <div class="modal" hidden></div>
</div>`;
      const q = (s) => r.querySelector(s);
      this._$ = {
        board: q('.board'), list: q('.list'), title: q('.title'), urtop: q('.urtop'), tools: q('.tools'), pause: q('.pause'), vp: q('.vp'),
        world: q('.world'), frames: q('.frames'), trays: q('.trays'), edges: q('.edges'), nodes: q('.nodes'), notes: q('.notes'),
        empty: q('.empty'), frameov: q('.frameov'), framebar: q('.framebar'), legend: q('.legend'), loading: q('.loading'), toast: q('.toast'),
        drawer: q('.drawer'), page: q('.page'), stage: q('.stage'), modal: q('.modal'), cardhint: q('.cardhint'), litbar: q('.litbar'), ttip: q('.ttip'),
        edgebar: q('.edgebar'), links: q('.links'), lh: q('.lh'), sbxpill: q('.sbxpill'), flow: q('.flow'), flowx: q('.flowx'), vtabs: q('.vtabs'), secbar: q('.secbar'), outline: q('.outline'), viewsw: q('.viewsw'), shgrip: q('.shgrip'), dftbar: q('.dftbar'),
      };
      // the shadow root outlives a rebuild in another language (_relang): it keeps its listeners
      if (!this._rootOn) {
        this._rootOn = true;
        r.addEventListener('click', (e) => this._onClick(e));
        r.addEventListener('change', (e) => this._onChange(e));
        r.addEventListener('input', (e) => this._onInput(e));
        r.addEventListener('dblclick', (e) => this._onDbl(e));
        r.addEventListener('focusout', (e) => this._onBlur(e));
        r.addEventListener('focusin', (e) => this._onFocus(e));
        r.addEventListener('keydown', (e) => this._onKey(e));
      }
      const vp = this._$.vp;
      // (0.37.0) a phone's panel is a sheet: its grip is dragged up for the whole screen, down to close
      ['pointerdown', 'keydown'].forEach((ev) => this._$.shgrip.addEventListener(ev, (e) => this._gripOn(e)));
      vp.addEventListener('pointerdown', (e) => this._onDown(e));
      vp.addEventListener('pointermove', (e) => { if (this._linking && !this._linking.drag) this._linkMove(e); });
      vp.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      // holding a finger on a box to move it must not open the phone's own menu; and when the phone says it's a long
      // press (it buzzes then), the box is picked up at that moment, whatever HOLD_MS says (0.13.0)
      vp.addEventListener('contextmenu', (e) => { if (this._drag && this._drag.touch) { e.preventDefault(); this._lift(this._drag); } });
      this._$.drawer.addEventListener('mouseover', (e) => { const x = e.target.closest('.run, .dbrow, .wrow, .tline'); this._hover(x ? (x.classList.contains('tline') ? (x.dataset.hk || '').split(' ').find((k) => this._model && this._model.nodes.has(k)) : x.dataset.key) || null : null); });
      // hovering an arrow that comes from a template shows the template's value right now (9.3)
      const ed = this._$.edges;
      ed.addEventListener('pointerover', (e) => { const p = e.target.closest('path.hit'); if (p) this._edgeHover(p.dataset.e, e); });
      // pointing at a box traces its arrows through the shared lines it's on
      const ns = this._$.nodes;
      ns.addEventListener('pointerover', (e) => { if (e.pointerType === 'touch' || this._drag) return; const n = e.target.closest('.node'); this._setTrace(n ? this._busEdgesOf(n.dataset.key) : null); });
      ns.addEventListener('pointerleave', () => this._setTrace(null));
      ed.addEventListener('pointermove', (e) => this._ttPointerMove(e));
      ed.addEventListener('pointerout', (e) => this._ttPointerOut(e));
      this._$.drawer.addEventListener('mouseleave', () => this._hover(null));
      this._renderLegend();
      this._applyMode();
      this._watchModal();
      this._watchDrawer();
      this._watchSizes();
    }
    // the sizes something else goes by, asked again whenever they change, whoever changes them: the board's own (is it a phone's), and what
    // lies over the top of a list, under which its rows start (0.39.0b10: a list drawn before them kept the room of another function's tabs)
    _watchSizes() {
      if (!window.ResizeObserver) return;
      const { board, vtabs, secbar } = this._$;
      if (!this._ro) this._ro = new ResizeObserver((all) => { if (all.some((x) => x.target === this._$.board)) this._checkCompact(); if (all.some((x) => x.target !== this._$.board)) this._olTop(); });
      [board, vtabs, secbar].forEach((x) => this._ro.observe(x));
    }

    /* ---------- data loading ---------- */
    async _boot() {
      this._booting = true;
      let up = false;
      try {
        const d = await this._loadData();
        this._data = {
          v: 1,
          functions: Array.isArray(d.functions) ? d.functions.filter((f) => typeof f === 'string') : [],
          layouts: this._cleanLayouts(d.layouts),
          checks: d.checks && typeof d.checks === 'object' ? d.checks : {},
          ui: Object.assign({ current: null, list: true, outside: true, suggest: true, legend: false }, d.ui || {}),
        };
        // (0.39.0b9: how every function's checks did when this person last ran them all: kept beside the checks now, for every board)
        delete this._data.ui.healthRun;
        this._sync.markSaved(this._data);
        // (rc21) a first board the integration didn't take: none of it counts as stored, and it is saved again
        if (this._sync.notStored()) this._save();
        await Promise.all([this._loadRegistries('warm'), this._loadDescriptions()]);
        // the problem counts on the list, soon after the page is up (then as states and configs change)
        this._clock.once('probscan0', 2000, () => this._scanProblems());
        this._subscribe();
        this._renderLegend();
        this._applyMode();
        this._renderList();
        up = true; this._bootFails = 0;
        if (this._migrated) this._toast(T('moved_your_functions_and_layouts'));
        const want = this._mode() === 'panel' ? this._routeLabel() : null;
        if (want && !this._data.functions.includes(want)) this._toast(T('there_s_no_function_on_2', { want }));
        const cur = want && this._data.functions.includes(want) ? want : this._data.functions.includes(this._data.ui.current) ? this._data.ui.current : this._data.functions[0];
        // (0.37.0) the panel opened at its own address, with no function named, opens on Home; an address that names
        // a function opens it, as before. With no functions yet there is no Home: the welcome is shown.
        // A page's own address (a reload on it, a link to it) opens that page; one that names no page is Home, saying so.
        if (this._mode() === 'panel' && !want && this._data.functions.length) {
          const r = this._routeNow(), known = r.kind === 'page' && !!this._pageDraw(r.page);
          if (r.kind === 'lost') this._toast(T('page_lost', { what: r.what }));
          this._renderHeader(); this._setEmpty();
          this._showPage(known ? { page: r.page, parts: r.parts } : { page: 'home', parts: [] }, { fromRoute: known, replace: true });
        }
        else if (cur) await this._open(cur, false, { replace: true });
        else { this._renderHeader(); this._setEmpty(); }
        this._draftRead();
        this._staleCheck();
        this._resumeCapture();
        if (this._regWarm) this._clock.after('warm', 600, () => this._refreshWarm());
        // a snapshot on opening the board, once the page is up (kept only if something changed since the newest)
        if (this._snapOK && !this._snapOpened) { this._snapOpened = true; this._clock.after('snap-open', 5000, () => this._ha.soft(this._snaps.opened(), 'a snapshot on opening the board', null)); }
      } catch (e) {
        // (0.38.0rc25) what it starts from couldn't be read: nothing was shown, so nothing is held, and it starts again
        // by itself in 1, 2, 4 … 30 seconds (it stayed as it was until the page was loaded again)
        if (!up) {
          this._unsubscribe(); this._data = null;
          this._clock.after('boot', Math.min(30000, 1000 * 2 ** (this._bootFails = (this._bootFails || 0) + 1) / 2), () => { if (!this._data && !this._booting) this._boot(); });
        }
        this._fatal(e, !up);
      }
      this._booting = false;
    }

    async _fetchRegistries() {
      const d = await Promise.all([
        this._ws({ type: 'config/label_registry/list' }),
        this._ws({ type: 'config/entity_registry/list' }),
        this._ws({ type: 'config/device_registry/list' }),
        this._ws({ type: 'config/area_registry/list' }, { fallback: [] }),
        this._ws({ type: 'config/floor_registry/list' }, { fallback: [] }),
      ]);
      return d;
    }
    // the registries, through the store: asked now (how: undefined), as held ('held': just loaded), or, at start-up,
    // the last board's if they're recent ('warm', see WARM_MS: then asked again in the background)
    async _loadRegistries(how) {
      const user = this._hass.user && this._hass.user.id;
      this._regWarm = false;
      if (how === 'warm' && !this._store.has('reg') && REG && REG.user === user && Date.now() - REG.at < WARM_MS) { this._store.put('reg', REG.data, REG.asked); this._regWarm = true; }
      else if (how !== 'held') await this._store.load('reg');
      if (!this._regWarm) REG = { data: this._store.get('reg'), asked: this._store.at('reg'), at: Date.now(), user };
      this._index();
    }
    // after a warm start: fetch the registries again, and redraw only if something changed while the board was away
    async _refreshWarm() {
      if (!this._regWarm || !this.isConnected) return;
      const old = this._store.get('reg');
      const d = await this._ha.quiet(this._store.load('reg'), 'its calls to Home Assistant report their own failures', null);
      this._regWarm = false;
      if (!d || !this.isConnected) return;
      REG = { data: d, asked: this._store.at('reg'), at: Date.now(), user: this._hass.user && this._hass.user.id };
      // the same as the warm ones: only what deletion waited for (they're newer than the board data now)
      if (old && regSig(d) === regSig(old)) { this._index(); return; }
      await this._reload(true);
    }
    // registries asked now, for a plan the person is about to carry out (a change Home Assistant hasn't told of yet,
    // as an automation just deleted, is in them); a reload in flight asked after the click is shared
    // (0.36.5, D14) the registries as of now, for a plan about to write: asked now, and asked again if they changed while
    // being read
    async _regNow() { await this._store.load('reg'); if (this._store.stale('reg')) await this._store.asOfNow('reg'); this._index(); }
    // the maps the board reads, made from the registries in one place; and what the registries say is gone
    _index() {
      const [labels, ents, devs, areas, floors] = this._store.get('reg');
      this._areaMap = new Map((areas || []).map((a) => [a.area_id, a]));
      this._floorMap = new Map((floors || []).map((f) => [f.floor_id, f]));
      this._tgt = new Map(); this._src = new Map();  // what areas and helpers contain changes with the registries
      setDomains(new Set(Object.keys(this._hass.states).map((id) => id.split('.')[0]).concat((ents || []).map((e) => e.entity_id.split('.')[0]))));
      this._regAt = this._store.at('reg');
      this._labels = labels || []; this._ents = ents || []; this._devs = devs || [];
      this._labelMap = new Map(this._labels.map((l) => [l.label_id, l]));
      this._entMap = new Map(this._ents.map((e) => [e.entity_id, e]));
      this._regIdMap = new Map(this._ents.map((e) => [e.id, e.entity_id]));
      this._devMap = new Map(this._devs.map((d) => [d.id, d]));
      // nothing is deleted on the strength of registries older than the board data: a label missing from them may
      // be one made since (0.9.2: the last board's registries, reused, deleted a function another board had made)
      if (this._data && this._store.newer('reg', 'data')) {
        // (0.36.10, S4) a label deleted in Home Assistant: its function leaves the list, and its layout and saved checks
        // are kept 30 days (back on the list if the label is made again), then go with its saved versions; hidden
        // functions keep theirs. No labels at all, or every function's gone at once, changes nothing
        const r = labelsGone(this._data, (l) => this._labelMap.has(l), this._labels.length, Date.now());
        if (r.changed) this._save();
        r.dropped.forEach((l) => this._ha.quiet(this._boardForget(l), 'what is kept of a label gone 30 days goes at a later read; another board may have done it first', null));
      }
    }
    _cleanLayouts(all) {
      const out = {};
      if (all && typeof all === 'object' && !Array.isArray(all)) Object.entries(all).forEach(([k, L]) => { out[k] = cleanLayout(L); });
      return out;
    }

    _subscribe() {
      if (this._unsubs.length || !this._hass) return;
      const c = this._haConn;
      const reload = () => { this._snaps.heard(); this._store.changed('reg'); this._store.changed('dtrig:'); this._store.changed('zw:'); this._clock.after('reg', 1200, () => this._reload()); };
      this._unsubs = [
        c.subscribeEvents((ev) => this._onRegistry(ev), 'entity_registry_updated'),
        // devices: only creation, removal, and labels, names or areas changing matter to the board (5.5)
        c.subscribeEvents((ev) => { const d = (ev && ev.data) || {}, ch = d.changes || {}; if (d.action !== 'update' || 'labels' in ch || 'name_by_user' in ch || 'name' in ch || 'area_id' in ch) reload(); }, 'device_registry_updated'),
        c.subscribeEvents(reload, 'label_registry_updated'),
        // (0.22.2) what a snapshot holds and nothing else here listens for: the snapshot on opening is older than it
        // (0.36.11, J05) an area or a floor renamed, made or removed: the boxes that name it, and what a target reaches
        c.subscribeEvents(reload, 'area_registry_updated'),
        c.subscribeEvents(reload, 'floor_registry_updated'),
        c.subscribeEvents(() => this._snaps.heard(), 'category_registry_updated'),
        c.subscribeEvents(() => { this._configChanged(); this._ew.heard('scene'); }, 'scene_reloaded'),
        c.subscribeEvents((ev) => this._onRun(ev), 'automation_triggered'),
        c.subscribeEvents((ev) => this._onRun(ev), 'script_started'),
        this._storeMode === 'shared' ? this._subscribeShared(c) : null,
        // saving an automation reloads it; saving a script calls script.reload (filtered by Home Assistant)
        c.subscribeEvents(() => { this._configChanged(); this._ew.heard('automation'); }, 'automation_reloaded'),
        c.subscribeMessage(() => { this._configChanged(); this._ew.heard('script'); }, { type: 'subscribe_trigger', trigger: { trigger: 'event', event_type: 'call_service', event_data: { domain: 'script', service: 'reload' } } }, { fallback: null }),
        // the connection lost and back (Home Assistant restarted, the network dropped): what was said meanwhile is gone
        c.onReady(() => this._catchUp()),
      ];
    }
    // what Home Assistant said while the board wasn't listening (it was off the page, or the connection was lost and
    // came back) never reached it: nothing it holds is taken as current; it reads the shared board data again, then
    // the registries, and opens the function again (a load is shared with one in flight asked late enough)
    _catchUp() {
      if (!this._data || this._booting) return;
      // (0.36.7, C02) a save that failed while the connection was gone is tried again now
      this._flushSave();
      // (0.36.10, S2) and the next change takes a snapshot of how things are now
      this._snaps.rearm();
      this._store.changed('reg'); this._heldOld();
      this._regWarm = false;
      this._clock.once('probscan2', 3000, () => this._scanProblems());
      this._clock.after('reg', 300, async () => {
        if (this._storeMode === 'shared') { await this._pausesRead(); this._draftRead(); await this._onShared({ what: 'all' }); }
        await this._reload();
        if (this._ew.watches.size) this._ew.heard();
      });
    }
    // changes saved by other boards: v0.4 integrations send them to subscribers; older ones fire a bus event
    async _subscribeShared(c) {
      try { return await c.subscribeMessage((m) => this._onShared(m), { type: 'functions_board/subscribe' }, { optional: 'an integration before 0.4 tells boards of changes with an event instead' }); }
      catch (e) { return c.subscribeEvents((ev) => this._onShared(Object.assign({ what: 'all' }, (ev && ev.data) || {})), 'functions_board_updated'); }
    }
    // what the board holds of configurations, and of what helpers go by, may be of before: asked for anew when it is next needed, and
    // no answer worked out on it counts any more
    _heldOld() { this._store.changed('cfg:'); this._src = new Map(); this._grefs = null; this._cfgGen = (this._cfgGen || 0) + 1; }
    // configs changed: forget the cached ones and redraw the open function, at most once a second
    _configChanged() {
      this._snaps.heard();
      this._heldOld();
      this._tuneRefresh();
      this._answersMoved();
      this._clock.once('probscan2', 3000, () => this._scanProblems());
      this._clock.once('cfg', 1000, () => {
        if (this._drag) { this._configChanged(); return; }
        const cur = this._data && this._data.ui.current;
        if (cur && this._data.functions.includes(cur)) this._open(cur, true).then(() => this._verRefresh());
      });
    }
    _unsubscribe() {
      const u = this._unsubs; this._unsubs = [];
      u.forEach((p) => this._ha.drop(p));
      // and the developer tools' own subscriptions (Phase 9)
      this._stopWatches(); this._stopMonitors(); this._edgeHoverEnd(); this._dbgStop(true);
      this._clock.cancel('conds-tick');
    }

    // held: the store has just loaded them
    async _reload(held) {
      try { await this._loadRegistries(held ? 'held' : undefined); } catch (e) { return; }
      this._renderList();
      this._answersMoved();
      const cur = this._data.ui.current;
      if (cur && this._data.functions.includes(cur)) await this._open(cur, true);
      // (0.37.1b5) a page showing (Home, Labels …) stays: a registry change with no function open took the person
      // from it to the first function
      else if (this._page && this._data.functions.length) this._pageSync();
      else await this._fnLeft();
    }

    async _onRegistry(ev) {
      const d = (ev && ev.data) || {}, id = d.entity_id;
      if (d.action === 'create' && this._capture && id) {
        const c = this._capture;
        if (await this._captureMatch(id, c)) await this._captured(id, c);
      } else if (d.action === 'update' && id && this._isWatched(id)) await this._rewatch(id);
      this._snaps.heard();
      if (id && /^(automation|script)\./.test(id)) this._store.changed('cfg:' + id);
      // every change to the registry makes what's held older than it (as of now waits for the reload)
      this._store.changed('reg');
      // (0.36.11, J05) an entity id renamed: the event names the new id, and the one on the board in old_entity_id
      const onBoard = (k) => !!(k && this._model && this._model.nodes.has(k));
      // (0.39.0b11) one that isn't on the board and is put in an area, or shown again: what a target reaches is another then
      const relevant = d.action !== 'update' || onBoard(id) || onBoard(d.old_entity_id) || Object.keys(d.changes || {}).some((k) => REACHES.has(k));
      if (relevant) this._clock.after('reg', 1200, () => this._reload().then(() => this._verRefresh()));
    }

    async _open(label, keep, opt = {}) {
      if (!label) return;
      // keep is building the open function again: one the person has moved off meanwhile stays shut (0.16.2: a rebuild
      // asked for a moment earlier, when a box's problems changed, opened it again over the one they'd gone to, so the
      // title's menu deleted the wrong function)
      if (keep && this._data.ui.current && this._data.ui.current !== label) return;
      // (0.37.0) a function built again while a page shows, with none drawn under it, waits until it's opened
      if (keep && this._page && !this._model) return;
      if (!keep && this._page) this._leavePage();
      const navGen = keep ? (this._navGen || 0) : (this._navGen = (this._navGen || 0) + 1);
      if (this._ver && this._ver.label !== label) { this._ver = null; this._$.board.classList.remove('vview'); }
      if (this._sbx && this._sbx.label !== label) this._closeDrawer();
      if (this._capture && this._capture.label !== label) this._capture = null;
      this._data.ui.current = label;
      this._palSeen(label);
      if (!keep && !opt.fromRoute) this._pushRoute(label, !!opt.replace);
      this._save();
      // (a function with no layout yet gets one)
      this._layout(label);
      if (!keep) {
        this._sel = null;
        this._selFrame = null; this._frameAlone = false;
        this._view = Object.assign({ x: 40, y: 40, k: 1 }, this._viewFor(label) || {});
        this._model = null;
        this._clearWorld();
        // what was watched, listened to or lit belongs to the function that was open (Phase 9)
        this._stopWatches(label); this._stopMonitors(); this._clearLit(true); this._edgeHoverEnd(); this._setTrace(null, true);
        this._cond = new Map(); this._condKeys = null;
      }
      this._renderList();
      this._renderHeader();
      this._$.loading.hidden = false;
      let model = null;
      const st0 = this._hass.states;
      try { model = await this._buildModel(label); } catch (e) { this._toast(T('could_not_read_this_function', { message: e.message || e })); }
      // (0.37.0) a big function's layout is worked out off the page before it's shown: the page answers meanwhile,
      // and what was on the board stays there
      const warm = model && this._data.ui.current === label && (this._navGen || 0) === navGen ? this._layWarmFor(model) : null;
      if (warm) { this._layWait(true); await warm; this._layWait(false); }
      this._$.loading.hidden = true;
      // (0.39.0b10: turn: read again since, while this one's layout was worked out, it isn't put over what is newer)
      if (!model || model.turn !== this._token || this._data.ui.current !== label || (this._navGen || 0) !== navGen) return;
      model.probSig = this._probSig(model, st0);
      this._model = model;
      this._applyCheckProblems(label);
      this._renderHeader();
      this._checksSoon(label);
      if (this._dw.state && this._dw.state.mode === 'problems') this._openProblems(!!this._dw.state.dismissed);
      else this._inspFnRefresh();
      this._place();
      this._render();
      if (!keep && !this._viewFor(label)) this._fit();
      this._loadRuns();
      this._afterOpen(label);
      this._renderVtabs();
      this._verFromUrl();
    }
    // the developer tools follow the open function (Phase 9)
    _afterOpen(label) {
      this._startMonitors();
      this._testCondsSoon(150);
      // time and sun conditions change without any state changing
      this._clock.every('conds-tick', 30000, () => { if (document.visibilityState === 'visible' && this.isConnected) this._testConds(); });
      this._dbgFollow(label);
    }
    // a menu item that opens a menu of its own opens it from the button its first menu came from
    _menuAt(el, act) {
      if (!el.closest('.menu')) return el;
      return this._$.tools.querySelector(`[data-act="${act}"]`) || el;
    }

    /* ---------- pointer: pan, zoom, drag nodes / frames / notes ---------- */
    _listen(on) {
      if (!this._mv) { this._mv = (e) => this._onMove(e); this._up = (e) => this._onUp(e); }
      if (on && !this._listening) {
        window.addEventListener('pointermove', this._mv); window.addEventListener('pointerup', this._up); window.addEventListener('pointercancel', this._up);
        this._listening = true;
      } else if (!on && this._listening) {
        window.removeEventListener('pointermove', this._mv); window.removeEventListener('pointerup', this._up); window.removeEventListener('pointercancel', this._up);
        this._listening = false;
      }
    }

    /* ---------- clicks, inputs, keys ---------- */
    _onClick(ev) {
      const el = ev.target.closest('[data-act],[data-fn],[data-run]');
      if (this._menuEl && !(el && this._menuEl.contains(el)) && !(this._menuAnchor && this._menuAnchor.contains(ev.target))) this._closeMenu();
      if (!el || el.tagName === 'SELECT') return;
      if (el.dataset.fn) {
        this._closeDrawer();
        if (this._compact) this._listOpen = false;
        this._open(el.dataset.fn);
        return;
      }
      const a = el.dataset.act, label = this._data && this._data.ui.current;
      const need = () => { if (!label) { this._toast(T('create_or_pick_a_function')); return false; } return true; };
      if (a && this._ver && !VER_OK_ACTS.test(a) && !(a === 'tool-run' && this._sbxOn())) { this._toast(T('ver_readonly')); return; }
      const h = a && this._acts().get(a);
      const inMenu = !!(this._menuEl && this._menuEl.contains(el));
      // a button whose action is still being carried out takes no second click (0.22.1)
      if (el.getAttribute('aria-busy') === 'true') return;
      const r = h ? h(el, { a, label, need, ev }) : null;
      if (r && typeof r.then === 'function') this._busy(el, r, a);
      // a menu item done is a menu closed (the problems' ⋯ items are the row's own actions, which don't close it)
      if (inMenu && this._menuEl && this._menuEl.contains(el)) this._closeMenu();
    }
    // (0.39.0) an action done from somewhere else than its button (the palette): through the same door, on the button itself where it
    // is in sight (a menu opens there, Pause asks there), else on one that stands for it
    _doAct(act, data = {}) {
      const same = (b) => b.dataset.act === act && Object.entries(data).every(([k, v]) => b.dataset[k] === String(v)), seen = [...this._$.tools.querySelectorAll('[data-act]')].find((b) => same(b) && b.offsetParent);
      const el = seen || Object.assign(document.createElement('button'), { type: 'button' });
      if (!seen) { el.dataset.act = act; Object.entries(data).forEach(([k, v]) => { el.dataset[k] = v; }); }
      this._onClick({ target: el });
    }
    // a handler that returns a promise: its button says it's busy, and is off, until the promise settles
    // (0.37.1) an action that throws is reported (the Diagnostics file, the console), not swallowed: before, the
    // button just came back on and nothing anywhere said its work had stopped half way
    _busy(el, p, act) {
      el.setAttribute('aria-busy', 'true');
      const off = el.tagName === 'BUTTON' && !el.disabled;
      if (off) el.disabled = true;
      // (0.37.1b2) how many actions are still at work: the net under Undo (_recSweep) waits for them
      this._acting = (this._acting || 0) + 1;
      const end = () => { this._acting = Math.max(0, (this._acting || 0) - 1); el.removeAttribute('aria-busy'); if (off) el.disabled = false; };
      p.then(end, (e) => { end(); this._ha.report('action', act || '', e); });
    }
    _acts() { return this._actMap || (this._actMap = actionMap(this._actionTables())); }
    /* ---------- actions (0.10.0): what every button does, one table per view ----------
       A button names its action with data-act; _onClick finds it here (actionMap() joins the tables, and refuses a
       name in two of them). A handler gets the button and { a, label, need, ev }: the action's name, the open
       function's label, need() (false, with a toast, when no function is open) and the click. Static rules: every
       data-act in the source has a handler here, and every handler here is used. */
    _actionTables() {
      const tables = {
        // the board: header tools, the boxes, the view
        canvas: {
          'hint-x': () => { this._data.ui.hintOff = true; this._save(); this._applyMode(); },
          'frame': (el, { need }) => { if (need() && this._model) this._addFrame(); },
          'note': (el, { need }) => { if (need() && this._model) this._addNote(); },
          // undoable, so no second click to confirm it
          'arr-go': () => { this._closeMenu(); return this._model ? this._arrange() : undefined; },
          'bdl-frame': (el) => this._bundleFrame(el.dataset.bid),
          'arr-dir': (el) => { this._closeMenu(); return this._model ? this._setDir(el.dataset.dir) : undefined; },
          'pause': (el) => this._pause(el),
          'off-list': (el) => { this._offList(el); },
          'off-pick': (el) => { this._closeMenu(); this._cxGo(el.dataset.k); },
          'on-all': () => this._onDo('all'),
          'on-ref': () => this._onDo('ref'),
          'on-pause': () => this._onDo('pause'),
          'on-save': () => { this._onDo('save'); },
          'zoomin': () => { this._zoomCenter(1.2); },
          'zoomout': () => { this._zoomCenter(1 / 1.2); },
          'fit': () => { this._fitPress(); },
          'fit-sel': () => { this._fitSel(); },
          'legend': () => {
            if (this._compact) this._legendOpen = !this._legendOpen;
            else { this._data.ui.legend = !this._data.ui.legend; this._save(); }
            this._renderLegend();
          },
          'open': (el, { a }) => { this._nodeAction(a, el); },
          'edit': (el, { a }) => { this._nodeAction(a, el); },
          'trace': (el, { a }) => { this._nodeAction(a, el); },
          'toggle': (el, { a }) => this._nodeAction(a, el),
          'remove': (el, { a }) => { this._nodeAction(a, el); },
          'add': (el, { a }) => this._nodeAction(a, el),
          'delete': (el, { a }) => { this._nodeAction(a, el); },
          'undelete': (el, { a }) => { this._nodeAction(a, el); },
          'node-more': (el) => { this._nodeMore(el); },
          'history': () => { if (this._sel) this._moreInfo(this._sel, 'history'); },
          'hl': (el) => { const at = this._menuAt(el, 'layout-menu'); if (this._menuEl && this._menuAnchor === at && at === el) this._closeMenu(); else this._hlMenu(at); },
          'hl-mode': (el) => { this._setHl({ mode: el.dataset.mode }); },
          'hl-depth': (el) => { this._setHl({ depth: +el.dataset.depth, mode: ['chain', 'off'].includes((this._data.ui.hl || {}).mode || 'chain') ? 'both' : this._data.ui.hl.mode }); },
          'hl-flt': (el) => { if (this._model) { const f = this._flt(this._model.label), k = el.dataset.key; this._setFlt(this._model.label, k, !f[k]); if (k === 'suggest') this._open(this._model.label, true); else this._placeSoon(() => { this._place(); this._render(); }); this._renderLegend(); this._refreshHl(); } },
          'frame-alone': () => { this._toggleFrameAlone(); },
          'frame-arrange': (el) => { this._arrangeFrame(el.dataset.fid); },
          'frame-rename': () => { this._renameFrame(); },
          'fdel': (el) => { this._delFrame(el.dataset.fid); },
          'ndel': (el) => { this._delNote(el.dataset.nid); },
          // the routes change with the style, and so does the automatic layout's spacing for them
          'hl-curved': () => { this._data.ui.curved = this._data.ui.curved !== true; this._save(); this._placeSoon(() => { this._place(); this._render(); }); this._refreshHl(); },
          'hl-cond': () => { this._data.ui.condres = this._data.ui.condres === false; this._save(); this._testConds(); this._refreshHl(); },
        },
        // the side drawer
        drawer: {
          'lens': (el, { need }) => { if (need()) this._lensGo(el.dataset.v); },
          'close': () => { this._closeDrawer(); },
          'newtab': () => {
            if (this._dw.state && this._dw.state.url) {
              // still watched once it's in its own tab: closing the drawer no longer ends the watch
              const w = this._dw.state.edKey && this._ew.get(this._dw.state.edKey);
              if (w) { w.external = true; w.closing = false; }
              window.open(this._dw.state.url, '_blank', 'noopener');
            }
          },
        },
        // dialogs, the toast, undo
        dialogs: {
          'fn-rename': () => { const i = this._$.modal.querySelector('input[name=name]'), c = this._$.modal.querySelector('.clash'); if (c) c.remove(); if (i) { i.focus(); i.select(); } },
          // (0.37.0) in a page's foot it is the way back: there is no dialog to close
          'modal-cancel': (el) => { if (el.closest('.page')) this._pageBack(); else this._closeModal(); },
          'modal-save': () => this._saveFn(),
          'about': () => { this._aboutModal(); },
          'diag': (el) => { this._diagModal(el.dataset.ver || null); },
          'diag-go': () => { this._diagGo(false); },
          'diag-copy': () => { this._diagGo(true); },
          'del-go': () => this._deleteGo(),
          // (not marked busy by _onClick: _step keeps Undo and Redo off while a step runs, and _renderUndo says when
          // there's nothing left to take back)
          'undo': () => { this._undo(); },
          'redo': () => { this._redo(); },
          'toast-act': (el) => {
            const t = this._toastActs[+el.dataset.i];
            this._$.toast.hidden = true; this._toastActs = []; this._toastKeep = null;
            if (t) t.fn();
            this._staleShow();
          },
        },
      };
      // each part's own table, under the part's name
      this._plugs().forEach((p) => { if (p.actions) tables[p.part] = p.actions; });
      return tables;
    }
    // a field changed: each part looks at it in turn, and the first that knows it handles it
    _onChange(e) {
      const t = e.target;
      this._plugs().some((p) => p.change && p.change(t));
    }
    // typed into: the same, for what each part reads as it's typed
    _onInput(e) {
      const t = e.target;
      if (!this._plugs().some((p) => p.input && p.input(t))) this._noteInput(t);
    }
    // a note on the board, typed into
    _noteInput(t) {
      if (!t.classList.contains('nbody') || !this._model) return false;
      const nt = this._layout(this._model.label).notes.find((x) => x.id === t.dataset.nid);
      if (nt) { nt.text = t.value; this._autosize(t); this._save(); }
      return true;
    }
    _onDbl(e) {
      const rowEl = e.target.closest('.olrow');
      if (rowEl && this._model) { const n = this._model.nodes.get(rowEl.dataset.key); if (n) { if (this._sel !== n.key) this._select(n.key); this._editOrOpen(n); } return; }
      const nodeEl = e.target.closest('.node');
      if (nodeEl && this._model) {
        const n = this._model.nodes.get(nodeEl.dataset.key);
        if (n && n.kind === 'tool') { if (n.tool.type === 'inject') this._testDialog(n.tool.test.target, n.tool.id); return; }
        if (n) this._editOrOpen(n);
        return;
      }
      const ft = e.target.closest('.ftitle, .fbtitle');
      // (0.23.1) two drags of the frame's bar in a row are not a double-click to rename it
      if (ft && this._model && !(this._frameDragAt && Date.now() - this._frameDragAt < 600)) this._renameFrame(ft.dataset.fid);
    }
    _onBlur(e) {
      const t = e.target;
      if (t.classList && t.classList.contains('ftin') && this._model) {
        const f = this._layout(this._model.label).frames.find((x) => x.id === t.dataset.fid);
        if (f && !t._cancel) { f.title = t.value.trim() || T('frame'); this._save(); if (t._before) this._layoutStep(this._model.label, t._before, T('rename_frame')); }
        this._clock.after('frames', 0, () => this._renderFrames());
      }
      if (t.classList && t.classList.contains('nbody') && this._model && t._before) {
        this._layoutStep(this._model.label, t._before, T('edit_note'));
        t._before = null;
      }
    }
    _onFocus(e) {
      const t = e.target;
      if (t.classList && t.classList.contains('node') && t.dataset.key) this._rove(t.dataset.key);
      if (t.classList && t.classList.contains('nbody') && this._model) t._before = this._snap(this._model.label);
    }
    // a small menu under a toolbar button
    _menu(anchor, items, title) {
      this._closeMenu(true);
      this._menuAnchor = anchor;
      const m = document.createElement('div');
      // (0.25.0) a menu opened from a dialog's row goes above the dialog
      m.className = anchor && anchor.closest && anchor.closest('.modal') ? 'menu overmodal' : 'menu';
      m.setAttribute('role', 'menu');
      m.innerHTML = (title ? `<div class="mtitle">${esc(title)}</div>` : '') + items.map((it) => it.sep ? '<div class="msep" role="separator"></div>'
        : `<button class="mi" role="${it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}"${it.checked === undefined ? '' : ` aria-checked="${!!it.checked}"`} ${it.act ? `data-act="${it.act}"` : ''} ${Object.entries(it.data || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${it.disabled ? 'disabled' : ''} ${it.title ? `title="${esc(it.title)}"` : ''}>`
          + (it.checked !== undefined ? `<ha-icon icon="${it.checked ? 'mdi:check' : 'mdi:blank'}"></ha-icon>` : it.icon ? `<ha-icon icon="${esc(it.icon)}"></ha-icon>` : '') + `<span>${esc(it.text)}</span></button>`).join('');
      this._$.board.appendChild(m);
      this._menuEl = m;
      this._placeMenu(m, anchor);
      // (0.39.0b10) Home Assistant's icons draw themselves a moment after they are put in, and the menu grows with them: over a phone's bar
      // it came down on the bar, and at the right it ran to the screen's edge. It is placed again as its size changes
      const grows = new ResizeObserver(() => { if (this._menuEl !== m) grows.disconnect(); else if (anchor.isConnected) this._placeMenu(m, anchor); });
      grows.observe(m);
    }
    _placeMenu(m, anchor) {
      const br = this._$.board.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
      m.style.maxHeight = '';
      // below it, or above it when there's more room there (the toolbar along the bottom of a narrow board);
      // never past the board's edge: a long menu scrolls
      // (above a bar along the bottom, above the whole bar, not only its button)
      const bar = anchor.closest('.tools'), at = bar && this._compact ? bar.getBoundingClientRect() : ar;
      const below = br.bottom - ar.bottom - 10, above = at.top - br.top - 10;
      const up = m.offsetHeight > below && above > below;
      m.style.maxHeight = Math.max(120, Math.round(up ? above : below)) + 'px';
      m.style.top = Math.round(up ? Math.max(6, at.top - br.top - 4 - Math.min(m.offsetHeight, above)) : ar.bottom - br.top + 4) + 'px';
      m.style.left = Math.round(Math.max(6, Math.min(ar.left - br.left, br.width - m.offsetWidth - 6))) + 'px';
    }
    _closeMenu(keepAnchor) {
      if (this._menuEl) {
        // focus that was in the menu goes back to the button that opened it (4.8)
        const had = this._menuEl.contains(this.shadowRoot.activeElement);
        this._menuEl.remove(); this._menuEl = null;
        if (had && this._menuAnchor && this._menuAnchor.isConnected) this._menuAnchor.focus();
      }
      if (!keepAnchor) this._menuAnchor = null;
    }
    // The phone app signs its page in through the app itself, and Home Assistant inside the drawer's frame can't
    // reach that sign-in, so its editors never load there. In the app, Home Assistant's own pages open full
    // screen instead; the app's Back returns to the board.
    _inApp() { return !!(this._hass && this._hass.auth && this._hass.auth.external); }
    _openDrawer(url, title, opt = {}) {
      // only Home Assistant's own pages open in the drawer (or in a new tab from it), never another address
      if (!SAME_ORIGIN.test(String(url))) return;
      const inApp = this._inApp() && /^\/config\//.test(url);
      const ed = this._watchEditor(url, title, inApp);
      if (inApp) { this._goTo(url, opt.capture); return; }
      if (!opt.capture) this._capture = null;
      this._goFrom(opt.from, 'frame');
      this._dw.open('frame', { url, title, edKey: ed ? ed.key : null });
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(title)}</span>${opt.capture && this._capture ? `<span class="dcap" title="${T('anything_you_create_here_gets', { fnName: esc(this._fnName(this._capture.label)) })}">${T('saves_into', { fnName: esc(this._fnName(this._capture.label)) })}</span>` : ''}${btn({ kind: 'icon', act: 'newtab', icon: 'mdi:open-in-new', label: T('open_in_a_new_tab') })}${helpBtn('building#editing-in-home-assistants-editor', T('help_editor'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><iframe title="${esc(title)}" src="${esc(url)}"></iframe>`);
      this._fitLitbar();
    }
    _closeDrawer() {
      const d = this._$.drawer;
      this._dw.close();
      d.hidden = true; this._put(d, '');
      this._endCapture();
      this._hover(null);
      this._nrBack();
      this._fitLitbar();
    }
    // a click on the board's empty space closes the drawer (0.23.2), unless closing it would lose what the board can't
    // keep: Home Assistant's own editor (its unsaved edits are its own), a sandbox session, the debugger's recording.
    // What is changed in Edit is kept with the function (the bar over the board says so)
    _clickAway() {
      const st = this._dw.state;
      if (!st || ['frame', 'sandbox', 'debug'].includes(st.mode) || this._linking) return;
      this._closeDrawer();
    }
    // Leaving the board for one of Home Assistant's pages (the phone app). The board stops while it's away, so
    // a create remembers what it's for, and when the board comes back, what was made meanwhile joins the
    // function. "Meanwhile" is measured by the registry's own clock, not the phone's.
    _goTo(url, capture) {
      const c = capture && this._capture;
      if (c) {
        const since = (this._ents || []).reduce((m, e) => Math.max(m, e.created_at || 0), 0);
        try { sessionStorage.setItem(CAPTURE_KEY, JSON.stringify({ label: c.label, kind: c.kind, domain: c.domain, since, at: Date.now() })); } catch (e) { /* the item just won't be labelled */ }
      }
      this._capture = null;
      if (this._dw.state) this._closeDrawer();
      // "from" is how Home Assistant's own navigation marks a page that was opened from another one; with it, the
      // editor's back arrow goes back here instead of to its own list
      history.pushState({ from: location.pathname }, '', url);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    }
    _boxName(k) {
      const n = this._model && this._model.nodes.get(k);
      return n ? n.name : String(k).includes(':') ? String(k).slice(String(k).indexOf(':') + 1) : this._nameOf(k);
    }
    // leaving the debug panel for another drawer stops recording
    _fmtState(k, state) {
      const st = this._hass.states[k];
      try { return st && this._hass.formatEntityState ? this._hass.formatEntityState(Object.assign({}, st, { state: String(state) })) : String(state); } catch (e) { return String(state); }
    }
    _stLow(k, state) { const s = String(this._fmtState(k, state)); return /^(input_)?(select|text)\./.test(k) ? s : this._valLow(s); }
    // a value as a sentence has it: in small letters, but for a measurement, whose unit is as it is written (it read "68 °f")
    _valLow(s) { return /^[-+]?\d/.test(String(s)) ? String(s) : String(s).toLowerCase(); }
    // what the words of a condition are given (lib/stopped.js): an entity's name, or one attribute of it ("Zone fan mode"), and a state
    // of it, or a value of that attribute, as a sentence has them
    _condWords() { return [(k, a) => (a ? this._subjName(k, a) : this._boxName(k)), (k, s, a) => (a ? String(this._subjVal(k, a, s)).toLowerCase() : this._stLow(k, s))]; }
    // a box's state as the board shows it: the sandbox's while it's open, Home Assistant's otherwise
    _stOf(k) {
      if (!this._sbxOn()) {
        // (0.37.0rc3) on a saved version's tab an automation is on or off as the version has it, not as it is now
        const st = this._hass.states[k], it = st && this._ver && this._ver.snap && this._ver.snap.items && this._ver.snap.items[k];
        return it && it.dom === 'automation' && typeof it.on === 'boolean' && (st.state === 'on' || st.state === 'off') ? Object.assign({}, st, { state: it.on ? 'on' : 'off' }) : st;
      }
      const s = this._sbx.eng.shown(k);
      return s ? { entity_id: k, state: String(s.state), attributes: s.attributes || {}, last_changed: s.last_changed, last_updated: s.last_updated, context: {} } : undefined;
    }
    // (0.37.1b3) with a time limit: Home Assistant tries the template in a worker first and refuses one slower than
    // that. Without one it renders on its own event loop, and a slow template (one typed in Template Studio, say)
    // stopped all of Home Assistant until it was done
    _renderRaw(template, variables) {
      if (!this._clock.running || !this.isConnected) return Promise.reject(new Error('stopped'));
      return new Promise((res, rej) => {
        let done = false, un = null, dropped = false;
        const dropOnce = (p) => { if (dropped || !p) return; dropped = true; this._ha.drop(p); };
        const fin = (f, v) => { if (done) return; done = true; this._clock.cancel(to); f(v); dropOnce(un); };
        const to = this._clock.deadline(8000, () => fin(rej, new Error('timeout')));
        un = this._haConn.subscribeMessage((m) => {
          if (!this._clock.running || !this.isConnected) { fin(rej, new Error('stopped')); return; }
          if (m && m.error) { if (m.level !== 'WARNING') fin(rej, new Error(String(m.error))); return; }
          fin(res, m ? m.result : null);
        }, { type: 'render_template', template, variables, strict: false, report_errors: true, timeout: RENDER_SECS }).then((u) => { if (done || !this._clock.running || !this.isConnected) dropOnce(u); return u; }).catch((e) => { fin(rej, new Error((e && (e.message || e.code)) || 'error')); return null; });
      });
    }
    // ---- the lenses (0.37.0, the rebuild's third phase): what the board is showing of the function. Now: as it is.
    // History: what ran and what changed (the drawer's debug mode, and Why? and a run's trace opened from it).
    // Sandbox: what would happen. Versions: what it was. A lens is the drawer's mode, so there is nothing to keep.
    _lensOf() {
      const st = this._dw.state, m = st && st.mode;
      // (History narrowed to one box is that box's History tab, not the lens)
      return m === 'sandbox' ? 'sandbox' : m === 'versions' ? 'versions' : (m === 'debug' && !this._dbgOnly()) || m === 'cause' || (m === 'frame' && ['history', 'why'].includes(this._goSince())) ? 'history' : 'now';
    }
    // a lens pressed: the one showing pressed again, or Now, is back to the board as it is
    _lensGo(v) {
      const cur = this._lensOf();
      if (v === 'now' || v === cur) { if (cur !== 'now') this._closeDrawer(); return; }
      if (v === 'history') { if (this._ver) this._toast(T('ver_no_history')); else this._openDebug(); }
      else if (v === 'sandbox') { if (this._data.ui.sbxIntro === false) this._openSandbox(); else this._sbxIntro(); }
      else if (v === 'versions') this._openVersions();
    }
    _lensDraw() {
      const t = this._$ && this._$.tools;
      if (!t) return;
      const cur = this._lensOf();
      t.querySelectorAll('.lens').forEach((b) => { const on = b.dataset.v === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    }
    // the part of the board the drawer leaves visible
    _openWidth() {
      const W = this._$.vp.clientWidth, d = this._$.drawer;
      // (a phone's sheet lies under the board, not beside it)
      return d && !d.hidden && this._dw.state && !d.classList.contains('sheet') ? Math.max(200, W - d.offsetWidth) : W;
    }
    // the height of the board a phone's sheet leaves in sight
    _openHeight() {
      const vp = this._$.vp, H = vp.clientHeight, d = this._$.drawer;
      if (!d || d.hidden || !this._dw.state || !d.classList.contains('sheet')) return H;
      return Math.max(80, Math.min(H, d.getBoundingClientRect().top - vp.getBoundingClientRect().top));
    }
    _fitLitbar() {
      const r = (12 + this._$.vp.clientWidth - this._openWidth()) + 'px', b = this._$.litbar, vt = this._$.vtabs, d = this._$.drawer;
      if (b && !b.hidden) b.style.right = r;
      // (0.37.0) a drawer that leaves no board to see (a phone) covers what is lit too: the bar waits under it, and is
      // there when the drawer closes
      // (0.37.0rc3: the sandbox's sheet on a phone leaves the board above it, and the bar of its steps sits on the sheet)
      const over = !!(d && !d.hidden && this._dw.state && this._dw.state.mode === 'sandbox' && d.classList.contains('sheet') && !d.classList.contains('full'));
      const covered = !over && !!(d && !d.hidden && this._dw.state && this._$.vp.clientWidth - d.offsetWidth < 200);
      if (b) { b.classList.toggle('covered', covered); const up = over ? d.offsetHeight + 12 + 'px' : ''; if (b.style.bottom !== up) b.style.bottom = up; }
      // the version tabs and their banner keep to the part of the board the drawer leaves free too
      if (vt) { vt.style.right = r; vt.classList.toggle('covered', covered); }
      if (this._selFrame) this._positionFrame();
      this._olFit();
      this._toastPlace();
    }
    // bring boxes into the visible part of the board, zooming out only when they don't fit
    _frameKeys(keys, extra) {
      const m = this._model, ns = [...new Set(keys)].map((k) => m && m.nodes.get(k)).filter(Boolean).concat(extra || []);
      if (!ns.length) return;
      const W = this._openWidth(), H = this._$.vp.clientHeight, v = this._view, pad = 50;
      const x0 = Math.min(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y)), x1 = Math.max(...ns.map((n) => n.x + n.w)), y1 = Math.max(...ns.map((n) => n.y + n.h));
      const inView = x0 * v.k + v.x >= 0 && y0 * v.k + v.y >= 0 && x1 * v.k + v.x <= W && y1 * v.k + v.y <= H - 60;
      if (inView) return;
      const k = Math.max(0.35, Math.min(v.k, (W - pad * 2) / Math.max(1, x1 - x0), (H - 60 - pad * 2) / Math.max(1, y1 - y0)));
      this._view = { k, x: (W - (x1 - x0) * k) / 2 - x0 * k, y: (H - 60 - (y1 - y0) * k) / 2 - y0 * k };
      this._applyView();
      this._saveView();
    }
    _stepText(s) {
      if (s.kind === 'state') return `${this._boxName(s.key)} → ${this._fmtState(s.key, s.state)}`;
      if (s.kind === 'run') return T('ran', { boxName: this._boxName(s.key) });
      if (s.kind === 'call') return s.svc;
      return s.text || '';
    }
    // (0.36.11) one way to change things (lib/change.js): each write only over what its tool read, nothing written when
    // any place has moved. Whatever was written is an undo step, also when a later write failed. Gives applyChanges'
    // result, with the recorder
    async _apply(writes, step, rec = this._rec()) {
      const r = await applyChanges(rec, writes);
      // (0.37.1, N29) whenever the recorder holds a write, not only when one is known to be done: a write whose
      // answer never came is recorded there too (unknown_outcome), and was dropped here
      if (this._keep(rec, step)) this._store.changed('cfg:');
      return Object.assign(r, { rec });
    }
    async _ensureSelector() {
      if (customElements.get('ha-selector')) return true;
      try {
        // Home Assistant loads its form widgets lazily; opening a built-in card editor loads them.
        if (window.loadCardHelpers) {
          const helpers = await window.loadCardHelpers();
          const card = await helpers.createCardElement({ type: 'button', entity: 'sun.sun' });
          if (card && card.constructor && card.constructor.getConfigElement) await card.constructor.getConfigElement();
        }
      } catch (e) { /* fall back to the plain inputs */ }
      await Promise.race([customElements.whenDefined('ha-selector'), this._clock.sleep(4000)]);
      return !!customElements.get('ha-selector');
    }
    _nameClash(l) {
      const m = this._$.modal, box = m.querySelector('.clash') || document.createElement('div');
      box.className = 'clash';
      const onBoard = this._data.functions.includes(l.label_id);
      box.innerHTML = onBoard
        ? `<b>${esc(l.name)}</b> ${T('is_already_a_function_on')}<div class="cbtns">${btn({ act: 'go', data: { label: l.label_id }, text: T('open_it') })}</div>`
        : `${T('a_home_assistant_label_called')} <b>${esc(l.name)}</b> ${T('already_exists_so_this_name')}<div class="cbtns">${btn({ act: 'fn-restore', data: { label: l.label_id }, text: T('put_it_back_on_the') })}${btn({ kind: 'text', act: 'fn-rename', text: T('choose_another_name') })}</div>`;
      // at the end of the dialog's body (0.21.0: the shared dialog has no .btns to go before)
      const body = m.querySelector('.dbd'), btns = m.querySelector('.btns');
      if (!box.isConnected && body) body.appendChild(box);
      else if (!box.isConnected && btns) btns.before(box);
    }
    // categories named after a function, one per scope; an existing one with the same name is reused. Made in a change
    // set (rec, 0.37.1b6: its Undo deletes one made here only while nothing else is filed under it). Returns { scope:
    // category_id } (the ids as made: the change set follows one made again under a new id, rec.idOf)
    async _categories(name, icon, scopes, rec) {
      const ids = {};
      for (const scope of scopes || ['automation', 'script', 'helpers']) {
        try {
          const list = await this._ws({ type: 'config/category_registry/list', scope });
          const f = (list || []).find((c) => String(c.name).toLowerCase() === name.toLowerCase());
          ids[scope] = f ? f.category_id : (await rec.registry('category', 'create', { scope, name, icon })).category_id;
        } catch (e) { if (e && e.code === 'no_snapshot') throw e; /* else leave this scope without a category */ }
      }
      return ids;
    }
    _closeModal() { this._txClosed(); this._$.modal.hidden = true; this._$.modal.innerHTML = ''; this._editing = null; this._arwDone(); this._tst = null; }
    // what the board changes in Home Assistant (also in the README)
    // what the board changes, for Help: what holds for all of it, then in groups that open (0.38.0rc25; one list of
    // two dozen before)
    _promise() {
      return {
        all: [T('every_change_is_shown_before'), T('privacy_promise')],
        groups: [
          { key: 'fn', title: T('promise_h_fn'), li: [T('creating_a_function_creates_a'), T('adding_or_removing_a_piece'), T('new_automations_scripts_helpers_and'), T('hide_from_board_leaves_the'), T('lm_promise'), T('pause_and_resume_turn_the'), T('pq_promise')] },
          { key: 'edit', title: T('promise_h_edit'), li: [T('tune_promise'), T('nb_promise'), T('ts_promise'), T('ver_promise_full'), T('park_promise'), T('it_can_also_delete'), T('kept_promise'), T('ver_del_promise'), T('tests_promise')] },
          { key: 'read', title: T('promise_h_read'), li: [T('the_debugger_watch_triggers_monitor'), T('ver_promise'), T('snap_promise'), T('start_promise'), T('missing_promise'), T('show_node_red_flows_in')] },
        ],
      };
    }
    // (r: how it went, for a rule: when it was broken, and for how long)
    _expText(x, got, r) {
      if (isRule(x)) return this._ruleText(x) + (r && r.at != null ? ` (${esc(this._ruleBroke(x, r))})` : '');
      const state = x.k === 'state' || x.k === 'attr', name = `<b>${esc(state ? this._subjName(x.id, x.k === 'attr' ? x.attr : null) : this._checkName(x.id))}</b>`, say = (s) => esc(String(this._subjVal(x.id, x.k === 'attr' ? x.attr : null, s)).toLowerCase());
      if (got == null) return state ? T('chk_x_state', { name, state: say(x.state) }) : x.k === 'ran' ? T('chk_x_ran', { name }) : x.k === 'stopped' ? T('chk_x_stopped', { name }) : T('chk_x_notran', { name });
      // (0.39.0b10: "Garage open timer should end idle; it ended active", where it read "ends idle (got active)")
      return `${state ? T('chk_w_state', { name, state: say(x.state) }) : x.k === 'ran' ? T('chk_w_ran', { name }) : x.k === 'stopped' ? T('chk_w_stopped', { name }) : T('chk_w_notran', { name })}; ${state ? (x.k === 'attr' && got === 'none' ? T('chk_g_noattr') : T('chk_g_state', { state: say(got) })) : this._ranGot(got, r, x.k)}`;
    }
    // what the runs of an automation came to, as a check found them ('stopped', 'error, running', 'none')
    // (0.39.0b13) more: how a check found it. One stopped on its way did run, up to there; what it did first is said where it shouldn't have run,
    // of each run by itself (after 0.39.0b14: also of two that ended the same way), those that went alike together
    _ranGot(got, more, k) {
      const W = { none: T('chk_g_none'), finished: T('chk_g_finished'), stopped: T('chk_g_stopped'), error: T('chk_g_error'), cancelled: T('chk_g_cancelled'), running: T('chk_g_running') };
      const how = String(got).split(', '), did = k === 'notran' && more && Array.isArray(more.did) ? more.did : [], say = (g) => (g === 'stopped' && more && more.part ? T('chk_g_part') : W[g] || esc(g));
      const first = (d) => (d.svc ? ' ' + T('chk_g_did', { what: esc([d.svc, d.ents.map((e) => this._boxName(e)).join(', ')].filter(Boolean).join(' \u2192 ')) }) : d.how === 'stopped' ? ' ' + T('chk_g_did_none') : '');
      const told = did.slice(0, 4).map((d) => { const t = say(d.how) + first(d); return d.n > 1 ? T('chk_g_times', { t, n: d.n }) : t; }), left = did.slice(4).reduce((n, d) => n + d.n, 0);
      const rest = [...new Set(how)].filter((g) => !did.some((d) => d.how === g)).map(say);
      return told.concat(rest).map((t, i) => (i ? T('chk_g_again', { t }) : t)).concat(left ? [P('chk_g_more', left)] : []).join('; ');
    }
    // the function's own layout, not a version's open in a tab
    _liveLayout(label) { return this._data.layouts[label] || this._layout(label); }
    // (0.39.0b13) how many places after the point a sensor is shown to (its settings, or what its integration suggests); null: as it is
    _nameOf(id) { const st = this._hass.states[id], e = this._entMap.get(id); return (st && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id; }
    // Home Assistant's own names for its actions ("Create persistent notification"): its frontend loads them when a page
    // needs them, so a view that says an action in words asks first, once; without them the words come from its id
    _svcWords() {
      const h = this._hass;
      if (!this._svcW) this._svcW = h && h.loadBackendTranslation ? this._ha.quiet(h.loadBackendTranslation('services'), 'the names of actions: said from their ids then', null) : Promise.resolve();
      return this._svcW;
    }
    // an action as Home Assistant names it, and its fields: by its translations, when the frontend has them; else by what came with it (a
    // notifier's, a script's own name); else from its id: "Turn on". A script is run
    _svcName(id) {
      const [dom, svc] = String(id).split('.'), all = this._hass && this._hass.services, at = all && all[dom] && all[dom][svc];
      if (!at) return null;
      const loc = (k) => { try { return (this._hass.localize && this._hass.localize(`component.${dom}.services.${svc}.${k}`)) || ''; } catch (e) { return ''; } };
      const name = loc('name') || at.name || humanize(svc), own = (f) => (at.fields && at.fields[f] && at.fields[f].name) || '';
      return { name: dom === 'script' && !SCRIPT_ACTS.has(svc) ? T('svc_run', { name }) : name, field: (f) => loc(`fields.${f}.name`) || own(f) || humanize(f) };
    }
    // (0.39.0b10) who names things for whoever says a step in words (lib/ver_diff.js): an entity as its box does, an action as Home Assistant
    // does. One for Edit, Overview, Versions, History and Replace, which said the same step in two ways; await _svcWords() first
    _says() { return Object.assign((k) => this._boxName(k), { act: (id) => this._svcName(id) }); }
    // a function's own icon, in its color
    _fnIconHtml(label) { const l = this._labelMap.get(label) || {}; return `<ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}" aria-hidden="true"></ha-icon>`; }
    // when an automation or script last ran
    _ranText(st) { const at = st.attributes.last_triggered; return at ? T('ran_when', { when: ago(at) }) : T('ran_never'); }

}
