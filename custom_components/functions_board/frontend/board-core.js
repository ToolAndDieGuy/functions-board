import { RENDER_SECS, namesId, identify, isNotFound, sameIdentity, verBehaves, platformOf, OFF_LIMIT, VERSION, HEALTH_ADDR, REC_IDLE_MS, actionMap, applyChanges, parseRoute, routePath, labelsGone, ago, analyze, anchor, arrowGeo, BADGES, BoardSync, bothWays, btn, buildUses, bundledGraph, canon, CAPTURE_KEY, clash, cleanCheck, cleanLayout, clearOf, clock, Clock, COLG, conflictProblems, cssColor, DEFS, dialog, dialogFoot, docUrl, Drawer, drawnLong, edgeGeom, EditorWatch, errText, esc, EXACT_RE, extent, fill, findBundles, findConflicts, findFunctions, findProblems, fitInFrame, focusSet, frameKeys, frameMembers, FULL_ONLY_TEST, helpBtn, HELPER_DOMAINS, HELPER_PLATFORMS, HOLD_MS, HomeSnapshots, HOP, ICONS, impactOf, inside, isSection, isWrite, LANG, lessMotion, Link, longArrows, loopEdges, markProblems, morph, NH, NOTIFY_EVENTS, NW, offWords, onState, snapOn, orthoSides, P, portYs, PROTO, Recorder, regSig, restoreApply, restorePlan, ROLE_RANK, roundPath, ROWG, SAME_ORIGIN, SAVE_RETRY_MAX, SAVE_RETRY_MS, SBX_PRESS, setCurved, setDomains, setLang, shorten, sides, Store, STORE, STYLE, T, TARGET_KEYS, TGT_RE, toList, toLoose, TPL_RE, trayGrid, trayRects, TYPE, uid, VER_HELPERS, VER_OK_ACTS, WARM_MS, Writer, XH, XW, JobCache, Offload, jobKey, layBig, layPack, layRun, layUnpack, routeApply, routeBig, routePack, routeRun } from './lib/index.js';

let REG = null, DESC = null;

export class FunctionsBoard extends HTMLElement {
    /* ======================================================================================================
       part: core: what every part shares: start and stop, data and sync, the store's maps, the open function and its
       model, drawing the board (boxes, arrows, view, pointer, keyboard, the Key, the bars), the board's modes (a
       version tab, the sandbox, a run lit on the board, an arrow being drawn), the drawer, the actions
       (_actionTables), undo
       ====================================================================================================== */
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._init();
      this._flushNow = () => { if (document.visibilityState !== 'visible') this._flushSave(); };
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
      this._snaps = new HomeSnapshots(this._ha, { ok: () => this._snapOK, state: () => this._snapState, probe: () => this._snapProbe(), entities: () => this._ents, loaded: (id) => !!(this._hass && this._hass.states[id]),
        where: () => (this._data && this._data.ui.current && !this._page ? this._fnName(this._data.ui.current) : '') });
      this._w = new Writer(this._ha, { clock: this._clock, can: (level) => level === 'organise' || this._full(), changed: (keys) => keys.forEach((k) => this._store && this._store.changed(k)), onWrite: (phase, what) => this._ew.saved(phase, what), before: (what) => this._beforeWrite(what) });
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
        allowed: () => this._full() && !this._ver,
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
    //   pages    { name: { draw, title, left } } its pages (left: what stops when the page is left)
    // Core asks these and never names a part for them, so a new part is its own file, its line where the parts are
    // mixed in (functions-board.js) and its entry in the map (lib/registry.js).
    _plugs() { return this._plugList || (this._plugList = (this.constructor.plugs || []).map(([part, make]) => Object.assign({ part }, make.call(this)))); }
    _pageOf(name) { const g = this._plugs().find((x) => x.pages && x.pages[name]); return g ? g.pages[name] : null; }
    // the user picked another language (4.9): stop what runs, save what is pending, and build the page again
    // as on a fresh visit. What Home Assistant set and Undo's steps stay; everything else starts over.
    _relang() {
      this._flushSave(); this._unsubscribe(); this._listen(false);
      if (this._twClosed) this._twClosed();
      if (this._ro) this._ro.disconnect();
      this._clock.stop();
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
      setLang(hass.language);
      // the user picked another language in their profile: start the page again in it (4.9)
      if (this._$ && this._lang !== LANG && !this._booting) this._relang();
      if (!this._$) this._build();
      // light or dark as Home Assistant is, from the first page on (0.21.0: it waited for a function's arrows, so the
      // welcome, the list and the first Import were drawn with dark mode's colors on a light page)
      const light = !(hass.themes && hass.themes.darkMode);
      this._$.board.classList.toggle('light', light);
      this._$.modal.classList.toggle('light', light);
      if (hass.user && !hass.user.is_admin) { this._renderNoAdmin(); return; }
      if (!this._data) { if (!this._booting) this._boot(); return; }
      this._clock.once('states', 1000, () => { this._cfgLate(); this._refreshStates(); });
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
      if (this._ro && this._$) this._ro.observe(this._$.board);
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
    _put(el, html) { morph(el, html); }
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
        this._toast(T('undo_unfinished_said'), [{ text: T('undo'), fn: () => this._undo() }]);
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
      let when;
      try { when = new Date(sn.at).toLocaleTimeString(this._hass.language || undefined, { hour: 'numeric', minute: '2-digit' }); } catch (e) { when = new Date(sn.at).toLocaleTimeString(); }
      return T('snap_fresh_said', { when });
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
      this._fbMode = r.fbMode;
      this._migrated = r.migrated;
      if (this._storeMode === 'shared') await this._snapProbe();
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
    _full() { return this._fbMode === 'full'; }
    _markSaved(part) { this._sync.markSaved(this._data, part); }
    _save() {
      if (!this._data) return;
      this._savePending = true;
      // off the page, with its clock stopped, it's written at once: a write finishes wherever the board is
      if (!this._clock.running) { this._flushSave(); return; }
      this._clock.after('save', 700, () => this._doSave());
    }
    // a change made just before the tab closes or the page is left still gets written
    _flushSave() {
      if (!this._savePending || !this._data) return;
      this._clock.cancel('save');
      this._doSave();
    }
    // (0.38.0) Everything of the board's own data that waits to be written, written and waited for: the integration
    // reads a function's layout and checks itself now (a version saved, a version planned), so what it reads must be
    // what this board shows. A write that failed is still pending afterwards (_doSave tries again): it is said there
    async _savedNow() {
      this._flushSave();
      await (this._saveChain || Promise.resolve());
    }
    // ... and the other way round: what the integration wrote of the board's own data (a version made active puts
    // its layout and saved checks back) taken in now, not when its notice arrives
    async _sharedNow(label) {
      if (this._storeMode !== 'shared' || !this._data) return;
      const asked = this._store.stamp();
      const r = await this._sync.takeRemote(this._data);
      this._store.put('data', true, asked);
      if (r && r.fbMode) this._fbMode = r.fbMode;
      if (label && this._sync.sepChecks) await this._sync.takeRemoteChecks(this._data, label);
    }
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
    }
    async _writeNow() {
      const conflicts = await this._sync.write(this._data);
      for (const c of conflicts) {
        // (0.36.5, B06) the list or a function's checks, stored with another board's changes meanwhile: taken in
        if (c.kind === 'functions') { this._renderList(); continue; }
        if (c.kind === 'checks') {
          // (0.37.1, N05) and one this board changed that another deleted meanwhile: kept, and said
          const said = [c.ids.length ? P('chk_both_changed', c.ids.length, { fnName: this._fnName(c.label) }) : '', (c.back || []).length ? P('chk_back_kept', c.back.length, { fnName: this._fnName(c.label) }) : ''].filter(Boolean).join(' ');
          if (said) this._toast(said);
          if (this._clearCheckRes) this._clearCheckRes(c.label);
          if (this._sbx && this._sbx.label === c.label) this._renderChecks();
          else this._checksDraw();
          continue;
        }
        // another board saved this function's layout since this one read it: its version won
        this._toast(T('was_rearranged_on_another_board', { fnName: this._fnName(c.label) }));
        if (this._model && this._model.label === c.label) this._placeSoon(() => { this._place(); this._render(); });
      }
    }
    async _onShared(msg) {
      // another open board (another admin, or this admin on another device) saved: take its changes
      const d = msg || {};
      if (this._storeMode !== 'shared' || !this._data) return;
      if (d.what === 'mode') { this._fbMode = d.mode === 'full' ? 'full' : 'organise'; this._$.board.classList.toggle('full', this._fbMode === 'full'); this._renderHeader(); this._renderNodebar(); return; }
      if (d.client && d.client === this._client()) return;
      if (d.what !== 'versions' && d.what !== 'nodered' && d.what !== 'tplwatch') this._snaps.heard();
      // another board read Node-RED: one showing older flows takes the new ones (only with Node-RED switched on)
      if (d.what === 'versions') { if (this._dw.state && this._dw.state.mode === 'versions' && d.label === this._data.ui.current) this._renderVersions(); return; }
      // (0.38.0) the integration's engine: something parked, put back or kept (the lists that show them are read
      // again), a version made active somewhere else (by another board, or by Home Assistant itself: everything
      // held of the function is read again)
      if (d.what === 'parking' || d.what === 'kept') { this._parkedHeard(d); return; }
      // (a switch parks and puts back without a notice for each piece: what is parked is read again after it, on the
      // board that asked too)
      if (d.what === 'switch') { this._parkedHeard(d); this._switchHeard(d); return; }
      if (d.what === 'nodered') {
        this._nrTheirs();
        return;
      }
      // (0.37.0) another board dismissed a template that hasn't been true, or brought one back
      if (d.what === 'tplwatch') { this._hhTrueTheirs(); return; }
      if (d.what === 'checks' && this._sync.sepChecks && d.label) {
        try {
          if (await this._sync.takeRemoteChecks(this._data, d.label) && d.label === this._data.ui.current) { this._renderChecks(); this._checksSoon(d.label); }
        } catch (e) { /* keep current checks */ }
        return;
      }
      const act = this.shadowRoot.activeElement;
      if (this._drag || (act && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName))) {
        // finish what's in hand first; pick the change up shortly after
        this._clock.after('remote', 1500, () => this._onShared({ what: 'all' }));
        return;
      }
      try {
        const asked = this._store.stamp();
        const r = await this._sync.takeRemote(this._data);
        // the board data is as new as this question: registries asked before it delete nothing it names
        this._store.put('data', true, asked);
        if (r && r.fbMode) this._fbMode = r.fbMode;
        this._staleCheck();
        this._renderList();
        if (this._data.ui.current && this._data.functions.includes(this._data.ui.current)) this._open(this._data.ui.current, true);
      } catch (e) { /* keep what we have */ }
    }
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
    _checksOf(label) {
      if (!label || (this._ver && this._ver.label === label)) return [];
      if (this._sync.sepChecks) {
        this._data.checks = this._data.checks || {};
        const L = this._data.layouts && this._data.layouts[label];
        if (L && Array.isArray(L.checks)) {
          if (!(this._data.checks[label] && this._data.checks[label].length) && L.checks.length) this._data.checks[label] = L.checks;
          delete L.checks;
        }
        return this._data.checks[label] || [];
      }
      return this._layout(label).checks || [];
    }
    _setChecks(label, list) {
      if (!label) return;
      if (this._sync.sepChecks) {
        this._data.checks = this._data.checks || {};
        if (list && list.length) this._data.checks[label] = list;
        else delete this._data.checks[label];
        if (this._data.layouts && this._data.layouts[label] && 'checks' in this._data.layouts[label]) delete this._data.layouts[label].checks;
      } else {
        this._layout(label).checks = list;
      }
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
      if (keep) this._clock.cancel('toast');
      else this._clock.after('toast', this._toastActs.length ? 9000 : 4500, () => { t.hidden = true; this._toastActs = []; this._staleShow(); });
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
    // the write gateway's hook (0.22.1): the first write waits for a snapshot of the home; if that takes a moment, the
    // board says so until it's done
    async _beforeWrite(what) {
      const p = this._snaps.beforeWrite(what);
      let done = false;
      this._clock.after('snap-wait', 300, () => { if (!done) this._toast(T('snap_wait'), null, 'snap'); });
      try { return await p; } finally { done = true; this._clock.cancel('snap-wait'); this._toastOff('snap'); }
    }
    _fatal(e) {
      console.error('functions-board', e);
      this._$.empty.hidden = false;
      this._$.empty.innerHTML = `<div><b>${T('the_functions_board_couldn_t')}</b><br>${esc(errText(e))}</div>`;
    }
    _twoStep(el, text, fn) {
      if (el.dataset.confirm) { delete el.dataset.confirm; el.innerHTML = el._orig; fn(); return; }
      el.dataset.confirm = '1'; el._orig = el.innerHTML; el.innerHTML = `<span>${esc(text)}</span>`;
      this._clock.after(null, 4000, () => { if (el.dataset.confirm) { delete el.dataset.confirm; el.innerHTML = el._orig; } });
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
      <div class="zoom"><button data-act="zoomout" title="${T('zoom_out')}">&minus;</button><button data-act="fit" title="${T('fit_everything')}"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button><button data-act="zoomin" title="${T('zoom_in')}">+</button></div>
      <div class="legend"></div>
      <div class="loading" hidden>${T('reading_configs')}</div>
      <div class="vtabs" hidden></div>
      <div class="secbar" role="navigation" aria-label="${T('sec_view_nav')}" hidden></div>
      <div class="sbxpill" hidden><ha-icon icon="mdi:flask-outline"></ha-icon>${T('sbx_pill')}</div>
      <div class="litbar" hidden></div>
      <div class="ttip" hidden></div>
      <div class="toast" role="status" aria-live="polite" hidden></div>
    </div>
    <div class="drawer" hidden></div>
    <button type="button" class="shgrip" data-act="sheet-size" aria-expanded="false" hidden><i></i></button>
    <div class="page" hidden></div>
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
        edgebar: q('.edgebar'), links: q('.links'), lh: q('.lh'), sbxpill: q('.sbxpill'), flow: q('.flow'), flowx: q('.flowx'), vtabs: q('.vtabs'), secbar: q('.secbar'), outline: q('.outline'), viewsw: q('.viewsw'), shgrip: q('.shgrip'),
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
      this._$.shgrip.addEventListener('pointerdown', (e) => this._sheetDown(e));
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
      if (window.ResizeObserver) { this._ro = new ResizeObserver(() => this._checkCompact()); this._ro.observe(this._$.board); }
    }

    /* ---------- data loading ---------- */
    async _boot() {
      this._booting = true;
      try {
        const d = await this._loadData();
        this._data = {
          v: 1,
          functions: Array.isArray(d.functions) ? d.functions.filter((f) => typeof f === 'string') : [],
          layouts: this._cleanLayouts(d.layouts),
          checks: d.checks && typeof d.checks === 'object' ? d.checks : {},
          ui: Object.assign({ current: null, list: true, outside: true, suggest: true, legend: false }, d.ui || {}),
        };
        this._markSaved();
        await Promise.all([this._loadRegistries('warm'), this._loadDescriptions()]);
        // the problem counts on the list, soon after the page is up (then as states and configs change)
        this._clock.once('probscan0', 2000, () => this._scanProblems());
        this._subscribe();
        this._renderLegend();
        this._applyMode();
        this._renderList();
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
        this._staleCheck();
        this._resumeCapture();
        if (this._regWarm) this._clock.after('warm', 600, () => this._refreshWarm());
        // a snapshot on opening the board, once the page is up (kept only if something changed since the newest)
        if (this._snapOK && !this._snapOpened) { this._snapOpened = true; this._clock.after('snap-open', 5000, () => this._ha.soft(this._snaps.opened(), 'a snapshot on opening the board', null)); }
      } catch (e) { this._fatal(e); }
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
        r.dropped.forEach((l) => this._ha.quiet(this._ws({ type: 'functions_board/version_delete', label: l, client: this._client() }), 'versions of a label gone 30 days go with its layout; another board may have deleted them first', null));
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
      if (this._savePending) this._flushSave();
      // (0.36.10, S2) and the next change takes a snapshot of how things are now
      this._snaps.rearm();
      this._store.changed('cfg:'); this._store.changed('reg');
      this._src = new Map(); this._grefs = null; this._cfgGen = (this._cfgGen || 0) + 1;
      this._regWarm = false;
      this._clock.once('probscan2', 3000, () => this._scanProblems());
      this._clock.after('reg', 300, async () => {
        if (this._storeMode === 'shared') await this._onShared({ what: 'all' });
        await this._reload();
        if (this._ew.watches.size) this._ew.heard();
      });
    }
    // changes saved by other boards: v0.4 integrations send them to subscribers; older ones fire a bus event
    async _subscribeShared(c) {
      try { return await c.subscribeMessage((m) => this._onShared(m), { type: 'functions_board/subscribe' }, { optional: 'an integration before 0.4 tells boards of changes with an event instead' }); }
      catch (e) { return c.subscribeEvents((ev) => this._onShared(Object.assign({ what: 'all' }, (ev && ev.data) || {})), 'functions_board_updated'); }
    }
    // configs changed: forget the cached ones and redraw the open function, at most once a second
    _configChanged() {
      this._snaps.heard();
      this._store.changed('cfg:'); this._src = new Map(); this._grefs = null; this._cfgGen = (this._cfgGen || 0) + 1;
      this._tuneRefresh();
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
      const cur = this._data.ui.current;
      if (cur && this._data.functions.includes(cur)) await this._open(cur, true);
      // (0.37.1b5) a page showing (Home, Labels …) stays: a registry change with no function open took the person
      // from it to the first function
      else if (this._page && this._data.functions.length) this._pageSync();
      else if (this._data.functions.length) await this._open(this._data.functions[0]);
      else { this._model = null; this._clearWorld(); this._renderHeader(); this._setEmpty(); }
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
      const relevant = d.action !== 'update' || onBoard(id) || onBoard(d.old_entity_id) || (d.changes && 'labels' in d.changes);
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
        this._stopWatches(label); this._stopMonitors(); this._clearLit(true); this._edgeHoverEnd();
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
      if (!model || this._data.ui.current !== label || (this._navGen || 0) !== navGen) return;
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
      if (this._pendingSelect && model.nodes.has(this._pendingSelect)) { this._select(this._pendingSelect); this._centerOn(this._pendingSelect); }
      this._pendingSelect = null;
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
    _routeNow() { return parseRoute(this._route && this._route.path); }
    _routeLabel() { const r = this._routeNow(); return r.kind === 'fn' ? r.label : null; }
    _followRoute() {
      const r = this._routeNow(), want = r.kind === 'fn' ? r.label : null;
      // (0.37.0) the bare address is Home; a page's address is that page (one this board doesn't draw yet is Home)
      if (!want) {
        if (r.kind === 'lost') this._toast(T('page_lost', { what: r.what }));
        const known = r.kind === 'page' && !!this._pageDraw(r.page), to = known ? { page: r.page, parts: r.parts } : { page: 'home', parts: [] };
        // with no functions yet there is no Home: the welcome, under whatever page was showing (Sort into functions)
        if (!this._data.functions.length && !known) { if (this._page) this._leavePage(); else if (this._data.ui.current) this._pushRoute(this._data.ui.current, true); return; }
        // (the address the board itself just wrote comes back here: the page is showing already)
        // (an address that named nothing is put right even then)
        const here = this._page && this._page.page === to.page && JSON.stringify(this._page.parts) === JSON.stringify(to.parts);
        if (here) { if (!known && r.kind !== 'home') this._pagePush(this._page, true); return; }
        this._showPage(to, { fromRoute: known || r.kind === 'home', replace: true });
        return;
      }
      if (want === this._data.ui.current && !this._page) return;
      if (this._data.functions.includes(want)) { this._closeDrawer(); this._open(want, false, { fromRoute: true }); }
      else { this._toast(T('there_s_no_function_on', { want })); if (this._page) this._pagePush(this._page, true); else this._pushRoute(this._data.ui.current, true); }
    }
    _pushPath(tail, replace) {
      // (a board in a page with no address of its own, about:blank, has no route to keep: the browser refuses one)
      if (this._mode() !== 'panel' || !this.isConnected || location.protocol === 'about:') return;
      const path = ((this._route && this._route.prefix) || '/functions') + tail;
      if (location.pathname === path) return;
      history[replace ? 'replaceState' : 'pushState'](null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!replace } }));
    }
    _pushRoute(label, replace) { if (label) this._pushPath(routePath({ kind: 'fn', label }), replace); }
    _pagePush(pg, replace) { this._pushPath(routePath(pg.page === 'home' ? { kind: 'home' } : { kind: 'page', page: pg.page, parts: pg.parts }), replace); }

    /* ---------- pages (0.37.0): Home, and the whole-home tools as they move out of dialogs ---------- */
    // what draws a page into the page host, by its name; none: the board has no such page (yet)
    _pageDraw(name) { const pg = this._pageOf(name); return pg ? pg.draw : null; }
    _pageTitle(name) { const pg = this._pageOf(name); return pg ? pg.title() : null; }
    // what a page stops when it's left, as closing its dialog did (Home health's running check, after the function in hand)
    _pageLeft(name) { const pg = this._pageOf(name); if (pg && pg.left) pg.left(); }
    // a page's work done: to the function it was for (the board under the page as it was, if it's that one), else
    // the function under the page, else Home
    async _pageDone(label) {
      const cur = this._data.ui.current, under = !!(cur && this._model && this._data.functions.includes(cur));
      if (label && this._data.functions.includes(label) && !(under && label === cur)) { await this._open(label); return; }
      if (under) { this._pageToBoard(); await this._open(cur, true); return; }
      this._showPage({ page: 'home', parts: [] });
    }
    // a page's Cancel or Close: up one view (a label from its merge, the list from a label), else Home
    _pageBack() {
      const pg = this._page;
      if (!pg) return;
      if (pg.parts.length) this._showPage({ page: pg.page, parts: pg.parts.slice(0, -1) }); else this._showPage({ page: 'home', parts: [] });
    }
    // from a page to the function's board under it, at its address (for an action that happens on the board)
    _pageToBoard() {
      if (!this._page) return;
      this._leavePage();
      if (this._data.ui.current) this._pushRoute(this._data.ui.current);
    }
    // show a page over the function's canvas, which stays as it is underneath (and can't be reached meanwhile)
    _showPage(pg, opt = {}) {
      if (!this._pageDraw(pg.page)) return;
      this._closeMenu();
      this._closeDrawer();
      if (this._compact) this._listOpen = false;
      const was = this._page && this._page.page;
      if (was && was !== pg.page) this._pageLeft(was);
      this._page = { page: pg.page, parts: (pg.parts || []).slice() };
      if (!opt.fromRoute) this._pagePush(this._page, !!opt.replace);
      this._pageSync(was !== pg.page);
    }
    _leavePage() {
      if (!this._page) return;
      const was = this._page.page;
      this._page = null;
      this._pageLeft(was);
      this._pageSync();
    }
    _pageSync(top) {
      const on = !!this._page, $ = this._$;
      $.board.classList.toggle('onpage', on);
      $.vp.inert = on;
      $.drawer.inert = on;
      $.page.hidden = !on;
      if (on) { if (top) this._put($.page, ''); this._pageDraw(this._page.page)(); if (top) $.page.scrollTop = 0; } else this._put($.page, '');
      this._renderHeader();
      this._renderList();
    }
    // the page showing drawn again from what's held now (the list was: counts and names may have changed)
    _pageRefresh() { if (this._page && !this._$.page.hidden) this._pageDraw(this._page.page)(); }
    _centerOn(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      // the middle of the part of the board the drawer leaves visible
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      v.x = this._openWidth() / 2 - (n.x + n.w / 2) * v.k; v.y = Math.min(r.height, this._openHeight()) / 2 - (n.y + n.h / 2) * v.k;
      this._applyView();
    }

    _clearWorld() {
      ['nodes', 'frames', 'notes'].forEach((k) => { this._$[k].innerHTML = ''; });
      this._$.edges.innerHTML = '';
      this._$.frameov.hidden = true;
      this._$.framebar.hidden = true;
      this._els = new Map();
      this._olApply(true);
    }

    async _fetchConfig(entityId) {
      // a saved version's own configs, while its tab is open
      const V = this._ver, it = V && V.snap.items[entityId];
      if (it && it.cfg && /^(automation|script)\./.test(entityId)) return this._verCfg(entityId, it);
      return this._liveConfig(entityId);
    }
    // what Home Assistant holds now, whatever tab is open (0.36.4, D27: the whole home's reads never take a version's).
    // Configs are kept for a minute; saving, reloading or closing the editor drawer makes them stale, and one read before
    // that is never taken as current (the store)
    // (0.36.5) if it kept changing while it was read, the newest read is given: these reads are for showing and analysing;
    // what writes reads Home Assistant itself just before (the Recorder, restore, Replace)
    // (0.37.0rc3) A piece seen in the registry before it had a state is read as having no config (_readConfig), and
    // the store keeps that answer a minute. Once its state is there the answer is out of date: it is asked again.
    _cfgSeen(entityId) {
      if (!this._noState || !this._noState.has(entityId) || !this._hass.states[entityId]) return false;
      this._noState.delete(entityId);
      this._store.changed('cfg:' + entityId);
      return true;
    }
    // (from the states' own tick, just before the boxes follow their states: a box that has a state now is built
    // again there, and reads its config afresh)
    _cfgLate() { if (this._noState && this._noState.size) [...this._noState].forEach((id) => this._cfgSeen(id)); }
    async _liveConfig(entityId) {
      this._cfgSeen(entityId);
      try { return await this._store.asOfNow('cfg:' + entityId, 60000); }
      catch (e) { if (e && e.code === 'still_changing') return this._store.get('cfg:' + entityId); throw e; }
    }
    async _readConfig(entityId) {
      // one in the registry that isn't loaded (left over, disabled, its YAML gone) has no config to read: Home
      // Assistant answers not_found, which would be reported as a failure every time (the problems list shows it)
      if (!this._hass.states[entityId]) { (this._noState || (this._noState = new Set())).add(entityId); return null; }
      const d = entityId.split('.')[0];
      let cfg = null;
      try { const r = await this._ws({ type: d + '/config', entity_id: entityId }, { optional: 'reported below unless it was deleted while it was read' }); cfg = r && r.config ? r.config : null; }
      catch (e) {
        // deleted while it was read (an Undo, another board, Home Assistant's editor): its state goes a moment after
        // its config, and that's no failure; anything else is reported
        if (e && e.code === 'not_found' && (await this._clock.sleep(1500)) !== false && !this._hass.states[entityId]) return null;
        this._ha.report('ws', d + '/config', e);
        return null;
      }
      const bp = cfg && cfg.use_blueprint;
      if (bp && bp.path) {
        // a blueprint automation/script stores only its inputs: ask Home Assistant for the filled-in config to read the wiring
        try {
          const r = await this._ws({ type: 'blueprint/substitute', domain: d, path: bp.path, input: bp.input || {} });
          if (r && r.substituted_config) cfg = Object.assign({}, r.substituted_config, { alias: cfg.alias, id: cfg.id, use_blueprint: bp });
        } catch (e) { /* keep the inputs-only config: the box shows, without arrows */ }
      }
      return cfg;
    }

    async _buildModel(label) {
      const token = ++this._token;
      const nodes = new Map(), edges = new Map(), tgts = [];
      const V = this._ver && this._ver.label === label ? this._ver : null;
      const members = V ? V.snap.members.filter((k) => !k.startsWith('device:')) : this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id);
      const devs = V ? V.snap.members.filter((k) => k.startsWith('device:')) : this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id);
      members.concat(devs).forEach((k) => {
        const n = this._mkNode(k, 'member');
        // its name as it was when the version was saved (renamed or deleted since)
        const it = V && V.snap.items[k];
        if (it && (it.cfg && it.cfg.alias || it.name)) n.name = (it.cfg && it.cfg.alias) || it.name;
        nodes.set(k, n);
      });
      const known = (x) => this._known(x);
      const logic = members.filter((e) => e.startsWith('automation.') || e.startsWith('script.'));
      const cfgs = await Promise.all(logic.map((e) => this._fetchConfig(e)));
      const an = logic.map((e, i) => (cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known) : null));
      let sug = [];
      if (this._flt(label).suggest) {
        // Related = any automation or script outside the function whose config references a member
        // (triggers on it, checks it, changes it, or calls it). Reads every config: ~30 ms for 120 items.
        const memberSet = new Set(members.concat(devs));
        // on a saved version's board, what's in the function now isn't "related" (it was added since)
        const now = V ? new Set(this._verMembers(label)) : null;
        const all = this._logicIds().filter((e) => !memberSet.has(e) && !(now && now.has(e)));
        const cf = await Promise.all(all.map((e) => this._fetchConfig(e)));
        all.forEach((e, i) => {
          if (!cf[i]) return;
          const a = analyze(cf[i], e.startsWith('script.'), known);
          const hits = new Set(a.refs.map((r) => r.ref).filter((r) => memberSet.has(r)));
          if (hits.size) sug.push({ e, a, n: hits.size });
        });
        sug.sort((x, y) => y.n - x.n);
        sug = sug.slice(0, 20);
      }
      // area, floor and label targets (including any target.exclude refs), resolved by Home Assistant itself (2.2)
      const exKeys = (r) => (r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : []);
      await this._resolveTargets(an.concat(sug.map((x) => x.a)).flatMap((a) => (a ? a.refs.flatMap((r) => (TGT_RE.test(r.ref) ? [r.ref] : []).concat(exKeys(r))) : [])));
      logic.forEach((e, i) => { if (an[i]) this._wire(e, an[i], nodes, edges, false, tgts); });
      sug.forEach(({ e, a }) => {
        const existing = nodes.get(e);
        if (existing && existing.kind === 'member') return;
        nodes.set(e, this._mkNode(e, 'suggest'));
        this._wire(e, a, nodes, edges, true, tgts);
      });
      // scenes and groups change their members (2.4), unseen; derived helpers read their inputs (2.3)
      const held = this._wireGroups(nodes);
      await this._wireSources(nodes, edges);
      // members no automation or script anywhere refers to (4.6)
      const refs = await this._globalRefs();
      nodes.forEach((n, k) => {
        if (n.kind !== 'member' || k.startsWith('automation.')) return;
        n.unref = refs ? !refs.has(k) : false;
      });
      // a target's entities that are on the board get their own arrow too
      tgts.forEach(({ src, r, ref, suggest }) => this._targetEntities(ref, r).forEach((id) => {
        const t = nodes.get(id);
        if (id !== src && t && (!suggest || t.kind === 'member')) this._link(edges, src, id, r, ref);
      }));
      if (token !== this._token) return null;
      const list = [...edges.values()];
      const writers = new Map();
      list.forEach((e) => {
        if (e.role === 'action' || e.role === 'call') {
          const w = writers.get(e.to) || new Set(); w.add(e.from); writers.set(e.to, w);
        }
      });
      nodes.forEach((n, k) => { n.writers = writers.has(k) ? [...writers.get(k)].filter((x) => /^(automation|script)\./.test(x)).length : 0; });
      // loops are found on the entities behind area, floor and label targets, not on the target boxes:
      // motion in the nursery turning on the nursery's lights is no loop (2.2)
      const plain = list.filter((e) => !TGT_RE.test(e.from) && !TGT_RE.test(e.to)), extra = held.slice();
      tgts.forEach(({ src, r, ref, suggest }) => {
        if (suggest) return;
        const inbound = r.role === 'trigger' || r.role === 'condition';
        this._targetEntities(ref, r).forEach((id) => {
          if (id === src) return;
          const from = inbound ? id : src, to = inbound ? src : id;
          if (edges.has(from + '>' + to)) return;
          extra.push({ id: from + '>' + to + '|' + ref, from, to, role: r.role, svcs: new Set(r.svc ? [r.svc] : []), tfs: r.role === 'trigger' && r.tf ? [r.tf] : [], anyTrig: r.role === 'trigger' && !r.tf, box: inbound ? ref + '>' + src : src + '>' + ref });
        });
      });
      const keys = new Set([...nodes.keys()].filter((k) => !TGT_RE.test(k)));
      extra.forEach((e) => { keys.add(e.from); keys.add(e.to); });
      const loops = loopEdges([...keys], plain.concat(extra));
      list.forEach((e) => { e.loop = loops.has(e.id); });
      extra.forEach((e) => { if (loops.has(e.id) && edges.has(e.box)) edges.get(e.box).loop = true; });
      // Node-RED flows that use the function's pieces (2.7), only while that switch is on
      await this._nrNodes(nodes, list);
      // test buttons and monitor boxes kept in the layout (Phase 9), after the loop check: they are no part of it
      this._toolNodes(label, nodes, list);
      // what its automations and scripts point at that isn't there or can't work (0.9.0); a saved version is
      // judged against today's home too, since that's where it would be restored
      const found = findProblems(logic.map((e, i) => ({ key: e, refs: an[i] ? an[i].refs : [], both: bothWays(cfgs[i]) })), members.concat(devs), this._probCtx(label))
        .concat(this._fnConflicts(logic, an.map((x) => (x ? x.refs : [])), cfgs));
      // what was dismissed counts nowhere: not on the board, not in the list (a version shows everything)
      const sp = V ? { shown: found, hidden: [] } : this._splitProbs(label, found, (k) => !k.startsWith('q|') && !k.startsWith('c_'));
      markProblems(nodes, list, sp.shown);
      if (!V) this._noteProblems(label, sp.shown);
      return { label, nodes, edges: list, problems: sp.shown, dismissed: sp.hidden, ignored: sp.ignored || [] };
    }

    // its automations commanding the same entity opposite ways from the same cause (0.25.0, lib/health.js): worth a look
    _fnConflicts(ids, refs, cfgs) {
      return conflictProblems(findConflicts(ids.map((e, i) => ({ id: e, refs: refs[i] || [], cfg: cfgs[i] || null })), (r) => this._reached(r)));
    }
    // every entity, device and script that any automation or script refers to (cached with the configs)
    async _globalRefs() {
      if (this._grefs && Date.now() - this._grefsAt < 60000) return this._grefs;
      const all = this._logicIds();
      const cfgs = await Promise.all(all.map((e) => this._fetchConfig(e)));
      const set = new Set(), known = (x) => this._known(x), tg = [];
      all.forEach((e, i) => {
        if (!cfgs[i]) return;
        analyze(cfgs[i], e.startsWith('script.'), known).refs.forEach((r) => { if (r.ref !== e) { set.add(r.ref); if (TGT_RE.test(r.ref)) tg.push(r); } });
      });
      await this._resolveTargets(tg.flatMap((r) => [r.ref].concat(r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : [])));
      tg.forEach((r) => this._targetEntities(r.ref, r).forEach((id) => set.add(id)));
      // a device counts as used when an automation names it or one of its entities
      this._ents.forEach((e) => { if (e.device_id && set.has(e.entity_id)) set.add('device:' + e.device_id); });
      this._grefs = set; this._grefsAt = Date.now();
      return set;
    }
    // every automation and script that exists; a registry entry left over from a deleted one shows as a
    // restored, unavailable state and has no config to read
    _logicIds() {
      return Object.entries(this._hass.states).filter(([k, st]) => /^(automation|script)\./.test(k) && !(st.attributes && st.attributes.restored)).map(([k]) => k);
    }
    // one merged edge per pair: the strongest role wins, services and trigger filters accumulate
    _link(edges, a, b, r, via) {
      const inbound = r.role === 'trigger' || r.role === 'condition' || r.role === 'source';
      const from = inbound ? b : a, to = inbound ? a : b, id = from + '>' + to;
      let e = edges.get(id);
      if (!e) { e = { id, from, to, role: r.role, svcs: new Set(r.svc ? [r.svc] : []), tfs: [], anyTrig: false, via: via || null, lookup: r.via === 'vars' }; edges.set(id, e); }
      else { if (ROLE_RANK[r.role] > ROLE_RANK[e.role]) e.role = r.role; if (r.svc) e.svcs.add(r.svc); if (r.via !== 'vars') e.lookup = false; }
      if (r.role === 'trigger') { if (r.tf) e.tfs.push(r.tf); else e.anyTrig = true; }
      // for the developer tools: the conditions to test, templates to show live, triggers and actions to replay
      if (r.cond != null && !(e.conds || []).some((x) => x.c === r.cond)) (e.conds || (e.conds = [])).push({ c: r.cond, i: r.cidx });
      if (r.tpl) (e.tpls || (e.tpls = new Set())).add(r.tpl);
      if (r.trig && !(e.trigs || []).some((x) => x.t === r.trig)) (e.trigs || (e.trigs = [])).push({ t: r.trig, i: r.tidx });
      if (r.act && !(e.acts || []).includes(r.act)) (e.acts || (e.acts = [])).push(r.act);
      return e;
    }
    _wire(src, a, nodes, edges, suggest, tgts) {
      const { refs, badges } = a;
      const n = nodes.get(src);
      if (n) n.badges = badges;
      for (const r of refs) {
        const ref = r.ref;
        if (ref === src) continue;
        if (TGT_RE.test(ref)) {
          if (!suggest && !nodes.has(ref)) nodes.set(ref, this._mkNode(ref, 'outside'));
          if (!suggest) this._link(edges, src, ref, r);
          tgts.push({ src, r, ref, suggest });
          continue;
        }
        if (suggest) { const t = nodes.get(ref); if (!t || t.kind !== 'member') continue; }
        if (!nodes.has(ref)) nodes.set(ref, this._mkNode(ref, 'outside'));
        if (ref.startsWith('nact:') && r.title) { const bn = nodes.get(ref); bn.title = r.title; bn.name = T('button_3', { title: r.title }); }
        if (r.from && nodes.has(r.from)) this._link(edges, r.from, ref, r);  // a button hangs off its notification
        else this._link(edges, src, ref, r);  // _link points triggers and checks into src
      }
    }
    // what each purpose-specific trigger and condition can target (Home Assistant's triggers.yaml), read once
    async _loadDescriptions() {
      if (this._trigDesc) return;
      if (DESC) { [this._trigDesc, this._condDesc] = DESC; return; }
      const get = (type) => new Promise((resolve) => {
        let done = false, unsub = null;
        const fin = (v) => { if (done) return; done = true; this._clock.cancel(to); resolve(v || {}); this._ha.drop(unsub); };
        unsub = this._haConn.subscribeMessage((m) => fin(m), { type }, { fallback: null }).then((u) => { if (!u) fin({}); return u; });
        const to = this._clock.deadline(4000, () => fin({}));
      });
      [this._trigDesc, this._condDesc] = await Promise.all([get('trigger_platforms/subscribe'), get('condition_platforms/subscribe')]);
      if (Object.keys(this._trigDesc).length && Object.keys(this._condDesc).length) DESC = [this._trigDesc, this._condDesc];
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
    async _resolveTargets(keys) {
      const todo = [...new Set(keys)].filter((k) => !this._tgt.has(k));
      await Promise.all(todo.map(async (k) => {
        const i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1);
        const field = { area: 'area_id', floor: 'floor_id', label: 'label_id' }[kind];
        try {
          const r = await this._ws({ type: 'extract_from_target', target: { [field]: [id] } });
          this._tgt.set(k, { entities: (r && r.referenced_entities) || [] });
        } catch (e) { this._tgt.set(k, { entities: [] }); }
      }));
    }
    // a target's entities, narrowed to what the action or trigger can touch: light.turn_on on an area means
    // its lights; door.opened on an area means its door sensors (Home Assistant's own trigger description)
    _targetEntities(ref, r) {
      const t = this._tgt.get(ref);
      if (!t) return [];
      let ids = t.entities;
      if (r.sdom && r.sdom !== 'homeassistant') ids = ids.filter((id) => id.startsWith(r.sdom + '.'));
      else if (r.kind && r.kind.includes('.')) {
        const desc = (r.role === 'trigger' ? this._trigDesc : this._condDesc) || {};
        const d = desc[r.kind], filt = d && d.target && d.target.entity ? toList(d.target.entity) : null;
        if (filt) {
          ids = ids.filter((id) => filt.some((f) => {
            if (f.domain && !toList(f.domain).includes(id.split('.')[0])) return false;
            if (f.device_class) {
              const st = this._hass.states[id], reg = this._entMap.get(id);
              const dc = (st && st.attributes.device_class) || (reg && (reg.device_class || reg.original_device_class));
              if (!toList(f.device_class).includes(dc)) return false;
            }
            return true;
          }));
        } else {
          const dom = r.kind.split('.')[0];
          if (ids.some((id) => id.startsWith(dom + '.'))) ids = ids.filter((id) => id.startsWith(dom + '.'));
        }
      }
      if (r.ex && typeof r.ex === 'object') {
        const drop = new Set();
        toList(r.ex.entity_id).forEach((x) => { if (typeof x === 'string') x.split(',').map((s) => s.trim()).filter((s) => EXACT_RE.test(s)).forEach((s) => drop.add(s)); });
        toList(r.ex.device_id).forEach((d) => { if (typeof d === 'string') this._ents.forEach((e) => { if (e.device_id === d) drop.add(e.entity_id); }); });
        Object.entries(TARGET_KEYS).forEach(([k, pre]) => toList(r.ex[k]).forEach((x) => {
          const et = typeof x === 'string' && this._tgt.get(pre + ':' + x);
          if (et) et.entities.forEach((id) => drop.add(id));
        }));
        if (drop.size) ids = ids.filter((id) => !drop.has(id));
      }
      return ids;
    }
    // scenes and groups (2.4) draw no arrows to what they set or hold (0.11.1): arrows to only the ones on the board
    // for other reasons read as if that were all they do. Their box says how many; their arrows are the ones into what
    // triggers on them or reads them, and clicking one shows the rest. What they change still counts for loops: the
    // unseen links to their members on the board are returned for the loop check (a sensor group is read from its
    // members; the rest change theirs)
    _wireGroups(nodes) {
      const READ_ONLY = new Set(['binary_sensor', 'sensor', 'event']), held = [];
      [...nodes.keys()].forEach((k) => {
        const st = this._hass.states[k];
        if (!st || k.includes(':')) return;
        const dom = k.split('.')[0], reg = this._entMap.get(k);
        if (dom !== 'scene' && dom !== 'group' && !(reg && reg.platform === 'group')) return;
        const list = [...new Set(toList(st.attributes.entity_id).filter((x) => typeof x === 'string' && x !== k))];
        if (dom === 'scene') nodes.get(k).setN = list.length; else nodes.get(k).memN = list.length;
        list.forEach((m) => {
          if (!nodes.has(m)) return;
          const [from, to, role] = READ_ONLY.has(dom) ? [m, k, 'source'] : [k, m, 'action'];
          held.push({ id: from + '>' + to + '|held', from, to, role, svcs: new Set(), tfs: [], anyTrig: false });
        });
      });
      return held;
    }
    // what the boxes that may be derived helpers read (functions_board/sources), asked for those not known yet;
    // nodes: the model's, or [entity id, { kind: 'member' }] pairs
    async _askSources(nodes) {
      if (this._storeMode !== 'shared') return;
      // members, helpers, template entities, and MQTT entities (what topics they follow, 0.11.3), wherever they are
      const ask = [...nodes].filter(([k, n]) => !k.includes(':') && !/^(automation|script|scene|group)\./.test(k) && (n.kind === 'member' || this._scopeOf(k) === 'helpers' || ['template', 'mqtt'].includes((this._entMap.get(k) || {}).platform)))
        .map(([k]) => k).filter((k) => !this._src.has(k)).slice(0, 500);
      if (!ask.length) return;
      try {
        const r = await this._ws({ type: 'functions_board/sources', entity_ids: ask });
        ask.forEach((k) => this._src.set(k, (r && r.sources && r.sources[k]) || null));
      } catch (e) { ask.forEach((k) => this._src.set(k, null)); }
    }
    // the helpers among these that follow what they read, with their rules, for a sandbox (asked first if the board let
    // go of them: a config changed): id → { rule, reads }
    async _followRules(nodes, states) {
      await this._askSources(nodes);
      return Object.fromEntries([...this._src].filter(([k, x]) => x && x.rule && states[k]).map(([k, x]) => [k, { rule: x.rule, reads: x.entities }]));
    }
    async _wireSources(nodes, edges) {
      if (this._storeMode !== 'shared') return;
      await this._askSources(nodes);
      [...nodes.entries()].forEach(([k, n]) => {
        const s = this._src.get(k);
        if (!s) return;
        n.reads = s;
        s.entities.forEach((src) => {
          if (!nodes.has(src)) {
            if (n.kind !== 'member' || !(this._hass.states[src] || this._entMap.has(src))) return;
            nodes.set(src, this._mkNode(src, 'outside'));
          }
          this._link(edges, k, src, { role: 'source', svc: '' });
        });
        // an MQTT entity follows its topics: an arrow from each topic's box on the board (one a message is published
        // to, or a trigger listens on: the same topic, not a wildcard that also matches it)
        toList(s.topics).forEach((tp) => { if (nodes.has('mqtt:' + tp)) this._link(edges, k, 'mqtt:' + tp, { role: 'source', svc: '' }); });
      });
    }

    _mkNode(key, kind) {
      const n = { key, kind, badges: new Set(), writers: 0, x: 0, y: 0 };
      if (key.startsWith('device:')) {
        const d = this._devMap.get(key.slice(7));
        n.domain = 'device'; n.name = d ? d.name_by_user || d.name || T('device') : T('unknown_device'); n.icon = 'mdi:devices';
      } else if (key.startsWith('svc:')) {
        n.domain = 'service'; n.name = key.slice(4);
        n.icon = key.startsWith('svc:notify.') ? 'mdi:message-arrow-right-outline' : 'mdi:cog-play-outline';
      } else if (key.startsWith('event:')) {
        n.domain = 'event'; n.name = key.slice(6); n.icon = 'mdi:broadcast';
      } else if (key.startsWith('mqtt:')) {
        n.domain = 'mqtt'; n.name = key.slice(5); n.icon = 'mdi:access-point-network';
      } else if (key.startsWith('nact:')) {
        n.domain = 'button_press'; n.name = T('button_2', { key: key.slice(5) }); n.icon = 'mdi:gesture-tap-button';
      } else if (TGT_RE.test(key)) {
        const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
        const reg = kind === 'area' ? this._areaMap && this._areaMap.get(id) : kind === 'floor' ? this._floorMap && this._floorMap.get(id) : this._labelMap.get(id);
        const t = this._tgt.get(key), cnt = t ? t.entities.length : 0;
        n.domain = kind; n.name = ((reg && reg.name) || id) + ` (${cnt})`;
        n.icon = (reg && reg.icon) || { area: 'mdi:texture-box', floor: 'mdi:home-floor-1', label: 'mdi:label-outline' }[kind];
        n.targets = t ? t.entities : [];
      } else {
        n.domain = key.split('.')[0];
        const st = this._hass.states[key], reg = this._entMap.get(key);
        n.name = (st && st.attributes.friendly_name) || (reg && (reg.name || reg.original_name)) || key;
        n.icon = (reg && reg.icon) || (st && st.attributes.icon) || ICONS[n.domain] || 'mdi:shape-outline';
      }
      const small = kind === 'outside';
      n.w = small ? XW : NW; n.h = small ? XH : NH;
      return n;
    }

    // which arrow types and kinds of box show, per function (7.2); outside and related default to the global choice
    _flt(label) {
      const u = this._data.ui, f = (u.filters && u.filters[label]) || {};
      const on = (k) => f[k] !== false;
      return { trigger: on('trigger'), condition: on('condition'), source: on('source'), action: on('action'), call: on('call'),
        outside: f.outside != null ? !!f.outside : u.outside !== false, suggest: f.suggest != null ? !!f.suggest : u.suggest !== false,
        bundles: f.bundles != null ? !!f.bundles : u.bundles !== false,
        // 0.37.0: the function's Edit panel suggests each other part's main values (on unless the person hides them)
        tunesug: f.tunesug !== false,
        // 0.30.0: a lookup table's arrows drawn only for the box selected (off unless the person turns it on)
        lookups: f.lookups != null ? !!f.lookups : u.lookups === true,
        // 0.30.0: long arrows as references at their two ends (off unless the person turns it on)
        connectors: f.connectors != null ? !!f.connectors : u.connectors === true };
    }
    _setFlt(label, key, val) {
      const u = this._data.ui;
      u.filters = Object.assign({}, u.filters || {}, { [label]: Object.assign({}, (u.filters || {})[label] || {}, { [key]: val }) });
      this._save();
    }
    _visibleKeys() {
      const m = this._model, s = new Set();
      if (!m) return s;
      const f = this._flt(m.label);
      // an outside or related box is only there for its arrows: it goes when all of them are filtered out
      const shown = new Set();
      m.edges.forEach((e) => { if (f[e.role] !== false) { shown.add(e.from); shown.add(e.to); } });
      m.nodes.forEach((n, k) => {
        if (n.kind === 'outside' && (!f.outside || !shown.has(k))) return;
        if (n.kind === 'suggest' && (!f.suggest || !shown.has(k))) return;
        s.add(k);
      });
      // a section open (0.30.0): its pieces, and the boxes outside it they're wired to (its ports)
      const sv = this._secViewKeys(s);
      return sv || s;
    }
    // the arrows drawn. With lookups on (0.30.0), an arrow that only comes from a variables table (e.lookup) is left out
    // unless one of its ends is the box selected; o.layout leaves them all out (Auto-arrange makes no room for them),
    // o.all keeps them all (what's spoken, and moving between boxes with the keyboard)
    // With connectors on (0.30.0), a long arrow (_longIds) is drawn only while an end is selected, it's lit (a chain,
    // a run from the debugger or the sandbox) or live; o.keepLong keeps them (the chain lit from a box follows them)
    _visEdges(o) {
      const m = this._model;
      if (!m) return [];
      const vis = this._visibleKeys(), f = this._flt(m.label), all = !!(o && o.all), look = f.lookups && !all, sel = o && o.layout ? null : this._sel;
      const cx = f.connectors && !all && !(o && o.keepLong), now = Date.now(), lay = !!(o && o.layout);
      const shown = (e) => !lay && (e.from === sel || e.to === sel || this._focusEdges.has(e.id) || (this._liveE.get(e.id) || 0) > now);
      // laid out: only what's long on the graph is left out (what's long where the boxes are now is drawn so)
      const long = cx ? (lay ? ((L) => (e) => L.has(e.id))(this._longIds()) : this._isLong()) : null;
      return m.edges.filter((e) => vis.has(e.from) && vis.has(e.to) && f[e.role] !== false && !(look && e.lookup && e.from !== sel && e.to !== sel)
        && !(long && long(e) && !shown(e)));
    }
    // whether an arrow is long: on the graph (_longIds), or where its boxes are now (drawn far against the flow: across
    // the fold of a wide function, or between boxes moved by hand)
    _isLong() {
      const m = this._model, L = this._longIds(), V = this._vert(), pitch = V ? NH + ROWG : NW + COLG;
      return (e) => { if (L.has(e.id)) return true; const a = m.nodes.get(e.from), b = m.nodes.get(e.to); return !!a && !!b && a.x != null && b.x != null && drawnLong(a, b, V, pitch); };
    }
    _cxOn() { return !!this._model && this._flt(this._model.label).connectors; }
    // a connector's other end: selected (so its arrows are drawn) and brought to the middle of the board
    _cxGo(k) {
      if (!this._model || !this._model.nodes.has(k)) return;
      this._select(k);
      this._centerOn(k);
      const el = this._els.get(k);
      if (el) { this._roveKey = k; el.focus({ preventScroll: true }); }
    }
    // the long arrows of the function as it's shown (lookups left out when they are), worked out once per shape, on
    // what Auto-arrange lays out: the same boxes in the same order, the bundles as one box each. Taking the long
    // arrows away can make others long (a loop closed another way), so again on what's left until none are: then
    // every arrow Auto-arrange lays out is short in its own columns
    _longIds() {
      const m = this._model, f = this._flt(m.label), vis = this._visibleKeys();
      const sig = [m.edges.length, vis.size, f.lookups, f.bundles, f.trigger, f.condition, f.source, f.action, f.call].join('|');
      if (this._longMemo && this._longMemo.m === m && this._longMemo.sig === sig) return this._longMemo.set;
      const keys = [...vis].filter((k) => !k.startsWith('tool:')).sort((a, b) => this._sortKey(a).localeCompare(this._sortKey(b)));
      const all = this._visEdges({ layout: true, keepLong: true }).filter((e) => e.role !== 'tool'), set = new Set();
      for (let round = 0; round < 6; round++) {
        const left = all.filter((e) => !set.has(e.id)), B = this._bundlesOf(keys, left);
        const G = B.length ? bundledGraph(keys, left, B) : { keys, edges: left };
        const L = longArrows(G.keys, G.edges);
        if (!L.size) break;
        G.edges.forEach((e) => { if (L.has(e.id)) (e.of || [e]).forEach((x) => set.add(x.id)); });
      }
      this._longMemo = { m, sig, set };
      return set;
    }
    // a box's long arrows: [{ k, out }], the box at the other end and whether the arrow leaves this one
    _cxOf(key) {
      if (!this._cxOn()) return [];
      const long = this._isLong();
      return this._visEdges({ keepLong: true }).filter((e) => (e.from === key || e.to === key) && long(e)).map((e) => ({ k: e.from === key ? e.to : e.from, out: e.from === key }));
    }
    _lookupsOn() { return !!this._model && this._flt(this._model.label).lookups; }
    _lookNames(keys) { const ns = keys.map((k) => this._boxName(k)); return ns.length > 8 ? T('and_more_2', { names: ns.slice(0, 8).join(', '), n: ns.length - 8 }) : ns.join(', '); }
    _kindHead(k) {
      const n = this._model.nodes.get(k);
      const kind = n.kind === 'tool' ? T('tests_and_monitors') : n.kind === 'nodered' ? T('node_red_flows') : n.kind === 'suggest' ? T('related_2') : n.kind === 'outside' ? T('outside_items') : n.domain === 'automation' ? T('automations') : n.domain === 'script' ? T('scripts')
        : this._scopeOf(k) === 'helpers' ? T('helpers') : n.domain === 'device' ? T('devices') : T('other');
      // lookups on (0.30.0): one whose only arrows are a table's isn't one with no arrows
      if (this._lookupsOn() && this._model.edges.some((e) => e.lookup && (e.from === k || e.to === k))) return T('looked_up_only', { kind });
      if (this._cxOn() && this._cxOf(k).length) return T('only_long_arrows', { kind });
      return T('with_no_arrows', { kind });
    }
    _sortKey(k) {
      const n = this._model.nodes.get(k);
      const r = n.kind === 'member' ? (n.domain === 'automation' ? 0 : n.domain === 'script' ? 1 : HELPER_DOMAINS.has(n.domain) ? 2 : 3)
        : n.kind === 'suggest' || n.kind === 'nodered' ? 4 : n.kind === 'tool' ? 6 : 5;
      return r + ':' + String(n.name).toLowerCase();
    }

    // what _place lays out, read from the model and the layout (nothing changed): also asked ahead of it (_layWarm)
    _placeIn() {
      setCurved(this._data.ui.curved === true);
      const m = this._model, L = this._layout(m.label), vis = this._visibleKeys();
      // test buttons and monitor boxes (Phase 9) take no part in the layout: adding one moves nothing else
      const tools = [...vis].filter((k) => k.startsWith('tool:')), E = this._visEdges({ layout: true }).filter((e) => e.role !== 'tool');
      const keys = [...vis].filter((k) => !k.startsWith('tool:')).sort((a, b) => this._sortKey(a).localeCompare(this._sortKey(b)));
      // (0.30.0) a section open has places of its own for what it shows (_nodesOf)
      // (0.30.0) a folded section's pieces aren't laid out: its box is, with their arrows merged into its own
      const into = this._secInto(), secIds = [...new Set(into.values())];
      const P = this._nodesOf(L), saved = keys.filter((k) => P[k] && !into.has(k)), fresh = keys.filter((k) => !P[k] && !into.has(k)), keep = new Set(L.keep || []);
      // after Auto-arrange with boxes kept in place, everything else is laid out together, clear of the kept boxes
      const around = saved.length && fresh.length && saved.every((k) => keep.has(k));
      const V = L.dir === 'down';
      const E2 = into.size ? this._secMerge(E, into) : E, freshS = new Set(fresh.concat(secIds));
      const lay = (around ? fresh : keys.filter((k) => !into.has(k))).concat(secIds), layE = E2.filter((e) => !around || (freshS.has(e.from) && freshS.has(e.to)));
      return { m, L, tools, E, keys, into, secIds, P, saved, fresh, keep, around, V, E2, lay, layE };
    }
    _place() {
      const { m, L, tools, E, keys, into, secIds, P, saved, fresh, around, V, lay, layE } = this._placeIn();
      const auto = this._layered(lay, layE, V);
      let dx = 0, dy = 0;
      if (around) {
        const sz = (k) => m.nodes.get(k), kb = saved.map((k) => [P[k].x, P[k].y, P[k].x + sz(k).w, P[k].y + sz(k).h]);
        const ab = fresh.map((k) => { const a = auto.get(k); return [a.x, a.y, a.x + sz(k).w, a.y + sz(k).h]; });
        const ext = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
        const K = ext(kb), A = ext(ab), clear = (ox, oy) => !ab.some((a) => kb.some((b) => a[0] + ox < b[2] + 40 && a[2] + ox + 40 > b[0] && a[1] + oy < b[3] + 40 && a[3] + oy + 40 > b[1]));
        const shape = (ox, oy) => { const w = Math.max(K[2], A[2] + ox) - Math.min(K[0], A[0] + ox), h = Math.max(K[3], A[3] + oy) - Math.min(K[1], A[1] + oy); return Math.abs(Math.log(w / h / 1.7)); };
        const tries = [[K[0] - A[0], K[1] - A[1]], [K[2] + 120 - A[0], K[1] - A[1]], [K[0] - A[0], K[3] + 120 - A[1]]];
        const ok = tries.filter(([ox, oy]) => clear(ox, oy));
        [dx, dy] = clear(...tries[0]) ? tries[0] : (ok.length ? ok : tries.slice(1)).sort((p, q) => shape(...p) - shape(...q))[0];
      } else if (saved.length && fresh.length) {
        dy = Math.max(...saved.map((k) => P[k].y + m.nodes.get(k).h)) + 100 - Math.min(...fresh.map((k) => auto.get(k).y));
        dx = Math.min(...saved.map((k) => P[k].x)) - Math.min(...fresh.map((k) => auto.get(k).x));
      }
      this._autoPos = new Map();
      // (0.28.0) where the layout put each bundle's tray, for the arrows' waypoints
      auto.forEach((a, k) => { if (k.startsWith('bundle:')) this._autoPos.set(k, [Math.round(a.x + dx), Math.round(a.y + dy)]); });
      // (0.30.0) right after Auto-arrange, a folded section goes where its box was laid out, its pieces moved with it
      if (this._secArranged) {
        this._secArranged = false;
        secIds.forEach((sid) => {
          const a = auto.get(sid), f = L.frames.find((g) => 'sec:' + g.id === sid);
          if (!a || !f) return;
          const x = Math.round(a.x + dx), y = Math.round(a.y + dy), mx = x - f.x, my = y - f.y;
          f.section.members.forEach((q) => { if (P[q]) P[q] = { x: P[q].x + mx, y: P[q].y + my }; });
          f.x = x; f.y = y;
          this._autoPos.set(sid, [x, y]);
        });
      }
      keys.forEach((k) => {
        const n = m.nodes.get(k), p = P[k];
        if (p) { n.x = p.x; n.y = p.y; return; }
        // a piece of a folded section without a place of its own yet: at the section's corner
        if (into.has(k)) { const f = L.frames.find((g) => 'sec:' + g.id === into.get(k)); n.x = f ? f.x : 0; n.y = f ? f.y : 0; return; }
        const a = auto.get(k);
        n.x = Math.round(a.x + dx); n.y = Math.round(a.y + dy);
        this._autoPos.set(k, [n.x, n.y]);
      });
      // a box new to an arranged function goes next to its most connected neighbour (7.4)
      if (!around && saved.length && fresh.length) {
        const placed = saved.map((k) => m.nodes.get(k));
        const overlaps = (n) => placed.some((o) => o !== n && n.x < o.x + o.w + 20 && n.x + n.w + 20 > o.x && n.y < o.y + o.h + 14 && n.y + n.h + 14 > o.y);
        fresh.forEach((k) => {
          const n = m.nodes.get(k), score = new Map();
          E.forEach((e) => {
            const other = e.from === k ? e.to : e.to === k ? e.from : null;
            // what it sets off counts double: an input reads best just left of what it triggers
            if (other && placed.includes(m.nodes.get(other))) score.set(other, (score.get(other) || 0) + (e.from === k && e.role === 'trigger' ? 2 : 1));
          });
          const best = [...score.entries()].sort((x, y) => y[1] - x[1])[0];
          if (best) {
            const b = m.nodes.get(best[0]), after = E.some((e) => e.from === best[0] && e.to === k);
            if (V) {
              // top to bottom: under what sets it off, over what it sets off
              n.y = Math.round(after ? b.y + b.h + 70 : b.y - n.h - 70); n.x = b.x;
              for (let i = 0; i < 40 && overlaps(n); i++) n.x += n.w + 20;
            } else {
              n.x = Math.round(after ? b.x + b.w + 80 : b.x - n.w - 80); n.y = b.y;
              for (let i = 0; i < 40 && overlaps(n); i++) n.y += n.h + 14;
            }
            this._autoPos.delete(k);
          }
          placed.push(n);
        });
      }
      // a tool box sits where it was put; one without a place (from another board, say) goes next to what it is for
      const all = keys.map((k) => m.nodes.get(k));
      tools.forEach((k) => {
        const n = m.nodes.get(k), p = L.nodes[k];
        if (p) { n.x = p.x; n.y = p.y; all.push(n); return; }
        const t = n.tool, tgt = m.nodes.get(t.type === 'inject' ? t.test && t.test.target : t.target);
        const hit = () => all.some((o) => n.x < o.x + o.w + 16 && n.x + n.w + 16 > o.x && n.y < o.y + o.h + 12 && n.y + n.h + 12 > o.y);
        if (tgt) { n.x = t.type === 'inject' ? tgt.x - n.w - 70 : tgt.x; n.y = t.type === 'inject' ? tgt.y : tgt.y + tgt.h + 30; }
        else { n.x = Math.min(0, ...all.map((o) => o.x)) - n.w - 80; n.y = Math.min(0, ...all.map((o) => o.y)); }
        for (let i = 0; i < 40 && hit(); i++) n.y += n.h + 12;
        all.push(n);
      });
      // the automatic layout's waypoints for arrows that skip columns, where both ends are still where it put them
      // (in the turned frame for top to bottom, where a real shift right is a shift down)
      this._routes = new Map([...(auto.routes || new Map())].map(([id, pts]) => [id, pts.map((p) => (V ? [p[0] + dy, p[1] + dx, p[2]] : [p[0] + dx, p[1] + dy, p[2]]))]));
      // a heading over unwired boxes stays only while none of them has been moved by hand
      this._heads = (auto.heads || []).filter((h) => h.keys.every((k) => !L.nodes[k])).map((h) => ({ x: Math.round(h.x + dx), y: Math.round(h.y + dy), text: h.text }));
    }
    _routeFor(e, sd) {
      const r = this._routes && this._routes.get(e.id);
      if (!r || sd[0] !== 'r' || sd[1] !== 'l') return null;
      const at = (k) => { const p = this._autoPos && this._autoPos.get(k), n = this._model.nodes.get(k) || (this._trays || []).find((t) => t.id === k); return p && n && Math.round(n.x) === p[0] && Math.round(n.y) === p[1]; };
      return at(e.from) && at(e.to) ? r : null;
    }

    /* ---------- rendering ---------- */
    _render() {
      if (!this._model) return;
      if (!this._secViewOn() && !this._$.secbar.hidden) this._$.secbar.hidden = true;
      const m = this._model, vis = this._visibleKeys(), shown = this._visEdges(), f = this._flt(m.label);
      // a box with arrows, all of them filtered out, says so (7.2)
      const cnt = new Map(), vis2 = new Set();
      m.edges.forEach((e) => { if (vis.has(e.from) && vis.has(e.to) && f[e.role] === false) { cnt.set(e.from, (cnt.get(e.from) || 0) + 1); cnt.set(e.to, (cnt.get(e.to) || 0) + 1); } });
      shown.forEach((e) => { vis2.add(e.from); vis2.add(e.to); });
      m.nodes.forEach((n, k) => { n.hidden = cnt.has(k) && !vis2.has(k) ? cnt.get(k) : 0; });
      // lookups on (0.30.0): what each box looks up in a table (on the box that reads it) and is looked up by
      const lk = new Map(), lkBy = new Map();
      if (f.lookups) m.edges.forEach((e) => { if (e.lookup && vis.has(e.from) && vis.has(e.to) && f[e.role] !== false) { (lk.get(e.to) || lk.set(e.to, []).get(e.to)).push(e.from); (lkBy.get(e.from) || lkBy.set(e.from, []).get(e.from)).push(e.to); } });
      m.nodes.forEach((n, k) => { n.looks = lk.get(k) || null; n.lookedBy = lkBy.get(k) || null; });
      // connectors on (0.30.0): each box's long arrows, out and in, marked on it
      const cxs = f.connectors ? this._isLong() : null;
      m.nodes.forEach((n) => { n.cxOut = null; n.cxIn = null; });
      if (cxs) this._visEdges({ keepLong: true }).forEach((e) => { if (!cxs(e)) return; const a = m.nodes.get(e.from), b = m.nodes.get(e.to); (a.cxOut = a.cxOut || []).push(e.to); (b.cxIn = b.cxIn || []).push(e.from); });
      this._renderFrames();
      // drawn in place (0.10.0): a box still there is the same element, so the one with focus keeps it
      this._put(this._$.nodes, [...vis].map((k) => this._nodeHTML(m.nodes.get(k))).join(''));
      this._els = new Map();
      this._$.nodes.querySelectorAll('.node').forEach((el) => this._els.set(el.dataset.key, el));
      this._renderNotes();
      this._renderMons();
      this._conn = this._connText();
      this._rove(this._sel || (this._roveKey && vis.has(this._roveKey) ? this._roveKey : [...vis][0]));
      this._applyView();
      // (0.37.0) the same model as a list, when that's the view chosen
      this._olApply(true);
      this._refreshStates();
      this._applyFocus();
      this._setEmpty();
    }

    _nodeHTML(n) {
      if (n.kind === 'tool') return this._toolHTML(n);
      const b = [...n.badges].filter((x) => BADGES[x]).map((x) => `<ha-icon icon="${BADGES[x][0]}" title="${BADGES[x][1]}"></ha-icon>`).join('')
        + (n.writers > 1 ? `<span class="wr" title="${T('changed_by_automations_or_scripts', { writers: n.writers })}">&#9998;${n.writers}</span>` : '')
        + (n.prob ? `<ha-icon class="prob p-${n.prob}" icon="${n.prob === 'error' ? 'mdi:alert-circle' : 'mdi:alert'}" title="${esc(this._probTitle(n.key))}"></ha-icon>` : '')
        + (n.unref ? `<ha-icon class="unref" icon="mdi:link-variant-off" title="${T('it_may_be_used_by', { extra: n.domain === 'script' ? T('no_automation_or_script_runs') : T('no_automation_or_script_refers') })}"></ha-icon>` : '')
        + (n.hidden ? `<span class="wr hid" title="${T('its_arrows_are_hidden_by')}">${P('n_hidden', n.hidden)}</span>` : '')
        + (n.looks ? `<span class="wr lku" title="${esc(T('lookups_t', { names: this._lookNames(n.looks) }))}"><ha-icon icon="mdi:table-search"></ha-icon>${n.looks.length}<span class="srt">${esc(P('lookups_n', n.looks.length))}</span></span>` : '')
        + (n.lookedBy && !n.looks ? `<ha-icon class="lkby" icon="mdi:table-arrow-right" title="${esc(T('looked_up_by_t', { names: this._lookNames(n.lookedBy) }))}"></ha-icon>` : '')
        + (n.cxIn ? `<span class="wr cxm cxi" title="${esc(T('cx_in_t', { names: this._lookNames(n.cxIn) }))}"><ha-icon icon="mdi:arrow-collapse-right"></ha-icon>${n.cxIn.length}<span class="srt">${esc(P('cx_in_n', n.cxIn.length))}</span></span>` : '')
        + (n.cxOut ? `<span class="wr cxm cxo" title="${esc(T('cx_out_t', { names: this._lookNames(n.cxOut) }))}"><ha-icon icon="mdi:arrow-expand-right"></ha-icon>${n.cxOut.length}<span class="srt">${esc(P('cx_out_n', n.cxOut.length))}</span></span>` : '')
        + ((this._layout(this._model.label).keep || []).includes(n.key) ? `<ha-icon class="kept" icon="mdi:pin" title="${T('kept_in_place_auto_arrange')}"></ha-icon>` : '');
      const vd = this._ver && this._ver.diff ? (this._ver.diff.changed.has(n.key) ? 'chg' : this._ver.diff.only.has(n.key) ? 'only' : '') : '';
      return `<div class="node ${n.kind} d-${esc(n.domain)}${vd ? ' vd-' + vd : ''}" data-key="${esc(n.key)}" role="button" tabindex="-1" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px">`
        + (vd ? `<span class="vdtag" title="${vd === 'chg' ? T('ver_changed_t') : T('ver_only_t')}">${vd === 'chg' ? T('ver_changed_tag') : T('ver_only_tag')}</span>` : '')
        + `<span class="tag">${esc(this._tagOf(n.key))}</span> <ha-icon class="ic" icon="${esc(n.icon)}"></ha-icon> <div class="txt"><div class="name">${esc(n.name)}</div> `
        + (n.kind === 'outside' ? '' : '<div class="sub"></div>') + '</div> '
        + (b ? `<div class="badges">${b}</div>` : '')
        // the points arrows leave from (right) and enter by (left); in Full manager, drag from one to draw an arrow
        // (top to bottom: in by the top edge, out by the bottom one)
        + (PROTO().ortho ? (() => { const V = this._vert(), at = V ? 'left' : 'top'; return portYs(V ? n.w : n.h).map((y) => `<span class="port pl" data-y="${y - 4}" style="${at}:${y - 4}px"></span><span class="port pr" data-y="${y - 4}" style="${at}:${y - 4}px"></span>`).join(''); })() : '') + '</div>';
    }

    _renderFrames() {
      if (!this._model) return;
      const L = this._layout(this._model.label);
      if (this._selFrame && !L.frames.some((f) => f.id === this._selFrame)) { this._selFrame = null; this._frameAlone = false; }
      const heads = (this._heads || []).map((h) => `<div class="khead" style="left:${+h.x}px;top:${+h.y}px">${esc(h.text)}</div>`).join('');
      this._$.frames.innerHTML = L.frames.filter((f) => this._secFrameShown(f)).map((f) => { const id = esc(f.id), sel = f.id === this._selFrame ? ' sel' : ''; if (isSection(f)) return this._secFrameHtml(f, sel); return `<div class="frame${sel}" data-fid="${id}" style="left:${+f.x}px;top:${+f.y}px;width:${+f.w}px;height:${+f.h}px"><div class="fhead" data-fid="${id}"><span class="ftitle" data-fid="${id}" title="${T('double_click_to_rename')}">${esc(f.title)}</span><button class="fdel" data-act="fdel" data-fid="${id}" title="${T('delete_frame_keeps_what_is')}">&times;</button></div></div>`; }).join('') + heads;
      this._renderFrameOv();
    }

    _renderNotes() {
      if (!this._model) return;
      const L = this._layout(this._model.label);
      this._$.notes.innerHTML = (this._secViewOn() ? [] : L.notes).map((n) => { const id = esc(n.id); return `<div class="note" data-nid="${id}" style="left:${+n.x}px;top:${+n.y}px;width:${+n.w || 240}px"><div class="nhead" data-nid="${id}"><ha-icon icon="mdi:note-text-outline"></ha-icon><button class="ndel" data-act="ndel" data-nid="${id}" title="${T('delete_note')}">&times;</button></div><textarea class="nbody" data-nid="${id}" rows="2" placeholder="${T('write_a_note')}">${esc(n.text)}</textarea></div>`; }).join('');
      this._$.notes.querySelectorAll('textarea').forEach((t) => this._autosize(t));
    }
    _autosize(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

    _status(n) {
      if (n.kind === 'tool') return { text: n.tool.type === 'inject' ? (this._full() ? T('test_button') : T('test_button_full_manager_only')) : T('monitor') };
      if (n.kind === 'nodered') {
        const tabLabel = n.nr.tabLabel, count = P('n_nodes', n.nr.size);
        return n.nr.off ? { text: T('node_red_off', { tabLabel, count }), off: true } : { text: T('node_red_3', { tabLabel, count }) };
      }
      const tn = TYPE[n.domain] || n.domain.replace(/_/g, ' ');
      let r;
      if (n.domain === 'device') {
        const d = this._devMap.get(n.key.slice(7));
        r = { text: T('device_2', { extra: d && d.model ? ' · ' + d.model : '' }) };
      } else if (n.domain === 'service') r = { text: T('action_2', { split: n.name.split('.')[0] }) };
      else if (n.domain === 'event') r = { text: T('event') };
      else if (n.domain === 'button_press') r = { text: T('notification_button_action', { extra: n.title ? ' "' + n.title + '"' : '', key: n.key.slice(5) }) };
      else if (TGT_RE.test(n.key)) {
        const names = (n.targets || []).map((id) => { const st = this._hass.states[id]; return (st && st.attributes.friendly_name) || id; });
        r = { text: T('target', { type: TYPE[n.domain], count: P('n_entities', names.length), n: names.length ? ': ' + names.slice(0, 8).join(', ') + (names.length > 8 ? '…' : '') : '' }) };
      }
      else if (n.domain === 'mqtt') r = { text: T('mqtt_topic') };
      else {
        const st = this._stOf(n.key);
        if (!st) r = { text: T('not_found', { tn }), warn: true };
        else if (st.state === 'unavailable') r = { text: T('unavailable_2', { tn }), warn: true };
        else if (n.domain === 'automation') {
          const run = (st.attributes.current || 0) > 0;
          r = { text: T('ran_3', { n: (st.state === 'on' ? T('on') : T('off')) + (run ? T('running_3') : ''), last_triggered: ago(st.attributes.last_triggered) }), off: st.state !== 'on', run };
        } else if (n.domain === 'script') {
          const run = st.state === 'on';
          r = { text: T('ran_2', { extra: run ? T('running_2') : T('idle'), last_triggered: ago(st.attributes.last_triggered) }), run };
        } else {
          let v;
          try { v = this._hass.formatEntityState ? this._hass.formatEntityState(st) : st.state; } catch (e) { v = st.state; }
          r = { text: tn + ' · ' + v };
        }
      }
      if (n.setN) r.text += ' · ' + P('sets_n', n.setN);
      if (n.memN) r.text += ' · ' + P('members_n', n.memN);
      if (n.kind === 'suggest') r.text = T('related', { text: r.text });
      if (this._sbxOn()) {
        // the sandbox: what runs there, and what it changed from the real state
        const eng = this._sbx.eng;
        if (/^(automation|script)\./.test(n.key)) {
          // its runs in the sandbox, not its last real run
          r.run = eng.running(n.key);
          const runs = eng.log.filter((e) => e.kind === 'run' && e.key === n.key).length, st = this._stOf(n.key);
          const on = n.domain === 'automation' ? (st && st.state === 'off' ? T('off') : T('on')) + ' · ' : '';
          r.text = on + (r.run ? T('sbx_running') : runs ? P('sbx_ran_n', runs) : T('sbx_not_run'));
          r.off = n.domain === 'automation' && !!st && st.state === 'off';
        }
        const was = this._hass.states[n.key], now = eng.changed.get(n.key);
        r.sbch = !!(now && (!was || String(was.state) !== String(now.state)));
        return r;
      }
      // a simulated state stays marked until the device or its integration reports again (9.2)
      if (this._sim.has(n.key)) {
        const st = this._hass.states[n.key];
        const at = this._simAt.get(n.key);
        if (st && st.context && st.context.id === this._sim.get(n.key)) { r.text += T('simulated_2'); r.sim = true; }
        // Home Assistant's word of the simulated state may come after its answer to setting it: until then the
        // state here is the one from before, which is no report from the device (0.9.1: this cleared the mark)
        else if (st && at && Date.parse(st.last_updated) < at) { /* not yet */ }
        else { this._sim.delete(n.key); this._simAt.delete(n.key); }
      }
      return r;
    }

    _refreshStates() {
      if (!this._model || !this._els) return;
      const m = this._model;
      // a box turned off, gone or unavailable since the board was built changes its problems: build it again
      if (m.probSig != null && !this._ver && this._probSig(m, this._hass.states) !== m.probSig) { m.probSig = null; this._clock.after('reprob', 300, () => this._open(m.label, true)); }
      this._els.forEach((el, k) => {
        const n = m.nodes.get(k);
        if (!n) return;
        const s = this._status(n);
        const sub = el.querySelector('.sub');
        if (sub && sub.textContent !== s.text) sub.textContent = s.text;
        const tip = n.name + (s.text ? ' — ' + s.text : '') + (n.kind === 'suggest' ? T('related_not_in_this_function_3') : n.kind === 'outside' ? T('outside_this_function_2') : '');
        if (el.title !== tip) el.title = tip;
        // what a screen reader says: first exactly what the box shows (so a voice command naming it finds it), then
        // what kind of box it is and what it's wired to (4.8)
        const shown = [...el.querySelectorAll('.vdtag,.tag,.name,.sub,.badges .wr')].map((x) => x.textContent.trim()).filter(Boolean).join(' ');
        const al = `${shown}${n.kind === 'suggest' ? T('related_not_in_this_function_2') : n.kind === 'outside' ? T('outside_this_function') : ''}${this._conn && this._conn.get(k) ? '. ' + this._conn.get(k) : ''}${n.prob ? '. ' + this._probTitle(k).replace(/\n/g, '. ') : ''}`;
        if (el.getAttribute('aria-label') !== al) el.setAttribute('aria-label', al);
        const pressed = String(k === this._sel);
        if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed', pressed);
        el.classList.toggle('off', !!s.off);
        el.classList.toggle('warn', !!s.warn);
        el.classList.toggle('running', !!s.run);
        el.classList.toggle('err', this._errKeys.has(k));
        el.classList.toggle('sim', !!s.sim);
        el.classList.toggle('sbch', !!s.sbch);
        // outside boxes have no state line: in the sandbox, a tag with the state
        if (this._sbxOn() && n.kind === 'outside') { const so = this._stOf(k), v = so ? this._fmtState(k, so.state) : ''; if (el.dataset.sbx !== v) el.dataset.sbx = v; }
        else if (el.dataset.sbx) delete el.dataset.sbx;
        const w = this._watching(k);
        el.classList.toggle('watching', !!w);
        if (w) { const t = 'watching' + (w.hits ? ' · ' + w.hits : ''); if (el.dataset.watch !== t) el.dataset.watch = t; } else if (el.dataset.watch) delete el.dataset.watch;
        const st = this._stOf(k);
        if (st && n.domain !== 'automation' && n.domain !== 'script' && n.kind !== 'outside') {
          const prev = this._prev.get(k);
          if (prev && prev !== st.last_changed) this._pulse(k);
          this._prev.set(k, st.last_changed);
        }
      });
      // (0.37.0) the list's rows say what the boxes say, in the same pass
      this._olStates();
      if (this._sel) {
        // the panel's actions say what the box's state allows (Turn off, Turn on)
        this._inspBarRefresh();
      }
      this._renderPause();
      // the checks' results follow the states they read (9.3); the debugger lists what the logbook leaves out (9.4)
      if (this._condKeys && this._condKeys.size) {
        const sig = [...this._condKeys].map((k) => { const s = this._hass.states[k]; return s ? s.state + s.last_changed : ''; }).join('|');
        if (sig !== this._condSig) { this._condSig = sig; this._testCondsSoon(); }
      }
      this._dbgStates();
    }

    // a big function's routes asked of the worker. The newest ask wins: one still waiting its turn gives way to it,
    // and an answer that isn't the newest's is kept but not drawn
    _routeAsk(key, job) {
      if (this._routeWant === key) return;
      this._routeWant = key;
      this._$.edges.classList.add('stale');
      this._ha.soft(this._off.run('route', job, { slot: 'route' }), 'arrows', false).then((res) => {
        if (res) this._ways.set(key, res);
        // (it failed there: worked out here from now on, where its error shows as it always did)
        else if (res === false) this._offMode = 'never';
        if (this._routeWant !== key) return;
        this._routeWant = null;
        if (res !== undefined && this._model && this.isConnected) this._drawEdges();
      });
    }
    _drawEdges() {
      const m = this._model;
      if (!m) { this._$.edges.innerHTML = ''; return; }
      setCurved(this._data.ui.curved === true);
      const E = this._bundleArrows(this._visEdges()), F = this._focus, out = [DEFS], labels = [], hits = [], now = Date.now(), PR = PROTO();
      const trayOf = new Map((this._trays || []).map((t) => [t.id, t]));
      this._renderTrays();
      this._secMark();
      this._$.board.classList.toggle('pc', !!PR.color);
      this._$.board.classList.toggle('full', !!this._full());
      const light = !(this._hass && this._hass.themes && this._hass.themes.darkMode);
      this._$.board.classList.toggle('light', light);
      this._$.modal.classList.toggle('light', light);
      // top to bottom: the arrows are routed left to right between the boxes turned a quarter turn (proxies with x and
      // y, width and height swapped), then drawn in a group reflected across the diagonal, which turns them back.
      // Text and check marks are put outside it, at the turned-back point, so they aren't mirrored
      const V = this._vert();
      this._$.board.classList.toggle('vert', V);
      const prox = new Map(), boxOf = (k) => {
        const n = m.nodes.get(k) || trayOf.get(k);
        if (!V || !n) return n;
        if (!prox.has(k)) prox.set(k, { key: n.key, kind: n.kind, x: n.y, y: n.x, w: n.h, h: n.w });
        return prox.get(k);
      };
      const tp = (x, y) => (V ? [y, x] : [x, y]);
      // a tray is one box to the arrows: its members are inside it
      const boxes = [...this._visibleKeys()].filter((k) => !this._trayOf.has(k)).map(boxOf).concat([...trayOf.keys()].map(boxOf));
      const marks = [], condOn = this._data.ui.condres !== false, mids = new Map(), fl = this._flow && this._sbxOn() ? this._flow : null;
      const dot = fl && fl.anim && fl.steps[fl.at] ? fl.steps[fl.at].links.find((l) => l.edge) : null;
      const geo = arrowGeo(E, boxOf, PR.ortho ? orthoSides : sides);
      let dots = [];
      const chev = [];
      if (PR.ortho) {
        // (0.37.0) the routes as a job (lib/laywork.js), kept by what they were worked out from: drawn again with
        // nothing moved, they aren't worked out again. A big function's are worked out off the page: the arrows
        // drawn stay, dimmed, until the new ones are in (_routeAsk draws again then)
        const job = routePack(geo, (e) => this._routeFor(e, ['r', 'l']), boxes), jk = jobKey(job);
        let kept = this._ways.get(jk);
        if (!kept && this._routeIsBig(job) && this._offOn()) {
          // (arrows drawn for another function are not this one's to keep meanwhile)
          if (this._orthoFor !== m.label) { this._ortho = null; this._$.edges.innerHTML = ''; }
          this._routeAsk(jk, job);
          return;
        }
        if (!kept) kept = this._ways.set(jk, routeRun(job));
        this._routeWant = null;
        this._$.edges.classList.remove('stale');
        const r = routeApply(geo, kept);
        this._orthoFor = m.label;
        this._ortho = { ids: geo.map((g) => g.e.id), routes: r.routes, owners: r.owners, hops: r.hops.map((m) => [...m]), boxes: geo.map((g) => [g.e.from, g.e.to]), vert: V };
        geo.forEach((g, i) => { const rp = roundPath(r.routes[i], r.hops[i]); g.gm = { d: rp.d, mx: rp.mid[0], my: rp.mid[1] }; });
        // a bus's dots light with it
        // a branch lights with its arrow
        dots = r.dots.map((dt) => Object.assign({ lit: !F || (dt.tag == null ? geo.some((g, i) => (r.owners[i] || []).includes(dt.own) && this._focusEdges.has(g.e.id)) : this._focusEdges.has(geo[dt.ri].e.id)) }, dt));
        // each arrow's direction, on runs that go back (right to left)
        geo.forEach((g, i) => {
          const pts = r.routes[i], hi = !!F && this._focusEdges.has(g.e.id), hp = r.hops[i] || new Map();
          for (let j = 1; j < pts.length; j++) {
            const u = pts[j - 1], v = pts[j], len = u[0] - v[0];
            if (Math.abs(u[1] - v[1]) > 0.5 || len < 70) continue;
            const n = Math.max(1, Math.floor(len / 320));
            for (let q = 1; q <= n; q++) {
              let x = u[0] - (len * q) / (n + 1);
              // (not on a hop)
              (hp.get(j) || []).forEach(([h0, h1]) => { if (x > Math.min(h0, h1) - HOP - 6 && x < Math.max(h0, h1) + HOP + 6) x = Math.min(h0, h1) - HOP - 8; });
              chev.push(`<path class="chev role-${esc(g.e.role)}${F && !hi ? ' dim' : ''}" d="M${x - 4},${u[1]} L${x + 4},${u[1] - 4.5} L${x + 4},${u[1] + 4.5} z"></path>`);
            }
          }
        });
      }
      for (const g of geo) {
        const e = g.e, way = g.gm ? null : this._routeFor(e, g.s), of = e.of || null;
        const gm = g.gm || edgeGeom(g.a, g.b, { sides: g.s, fa: g.fa, fb: g.fb, way, boxes: way ? null : boxes });
        // a bundle's arrow stands for its members' arrows: lit, live or with a problem when any of them is
        const any = (f) => (of ? of.some(f) : f(e));
        const hi = !!F && any((x) => this._focusEdges.has(x.id)), live = any((x) => (this._live.get(x.from) || 0) > now || (this._liveE.get(x.id) || 0) > now);
        const cls = ['e', 'role-' + e.role];
        if (of) cls.push('bdl');
        if (any((x) => x.loop)) cls.push('loop');
        if (any((x) => x.prob)) cls.push('prob');
        if (F) cls.push(hi ? 'hi' : 'dim');
        if (live) cls.push('live');
        if (this._selEdge === e.id) cls.push('esel');
        const RC = { trigger: 'trig', action: 'act', call: 'call' };
        const mk = PR.color ? (live ? 'hi' : RC[e.role] || (hi ? 'hi' : 'n')) : live ? 'blue' : e.loop ? 'amber' : hi ? 'hi' : 'n';
        const ms = e.role === 'trigger' ? ` marker-start="url(#fb-${PR.color && !live ? 'dottrig' : hi ? 'dothi' : 'dot'})"` : '';
        if (of) {
          // one arrow for many: it says how many, and points to the tray's boxes for the rest (no bar of its own)
          out.push(`<path class="${cls.join(' ')}" data-edge="${esc(e.id)}" d="${gm.d}" marker-end="url(#fb-${mk})"${ms}></path>`);
          hits.push(`<path class="hit" d="${gm.d}"><title>${esc(this._edgeTitle(of[0]) + ' · ' + P('bdl_and_more', of.length - 1))}</title></path>`);
          const r = this._ortho && this._ortho.routes[geo.indexOf(g)], end = r && (trayOf.has(e.from) ? r[0] : r[r.length - 1]);
          if (end) { const near = trayOf.has(e.from) ? r[1] : r[r.length - 2], dir = near && near[0] < end[0] ? -1 : 1, [cx, cy] = tp(end[0] + dir * 14, end[1] - 7); labels.push(`<text class="bcount${F && !hi ? ' dim' : ''}" x="${cx}" y="${cy}" text-anchor="middle">${of.length}</text>`); }
          if (dot && of.some((x) => x.id === dot.edge)) out.push(`<circle class="fdot" r="5.5"><animateMotion begin="indefinite" dur="0.65s" fill="freeze" path="${gm.d}"${dot.rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}></animateMotion></circle>`);
          continue;
        }
        const title = e.tpls && e.tpls.size ? '' : `<title>${esc(this._edgeTitle(e))}</title>`;
        out.push(`<path class="${cls.join(' ')}" data-edge="${esc(e.id)}" d="${gm.d}" marker-end="url(#fb-${mk})"${ms}></path>`);
        // a wider, invisible copy that is easier to hover; arrows from templates show their live value instead of a title
        hits.push(`<path class="hit${e.tpls && e.tpls.size ? ' tpl' : ''}" data-act="edge" data-e="${esc(e.id)}" d="${gm.d}">${title}</path>`);
        const [lx, ly] = tp(gm.mx, gm.my);
        mids.set(e.id, [lx, ly]);
        // the sandbox's flow: a dot runs along the step's arrow (in the same frame as the arrow)
        if (dot && dot.edge === e.id) out.push(`<circle class="fdot" r="5.5"><animateMotion begin="indefinite" dur="0.65s" fill="freeze" path="${gm.d}"${dot.rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}></animateMotion></circle>`);
        if (hi && e.svcs.size) labels.push(`<text x="${lx}" y="${ly - 6}" text-anchor="middle">${esc([...e.svcs].join(', '))}</text>`);
        // whether its check passes right now (9.3), or, in the sandbox's flow, whether it passed there
        // (0.25.0) live results are never drawn in the sandbox, even before _testConds clears what it had
        const fc = fl && fl.cond.get(e.id), c = !fc && condOn && !this._sbxOn() && this._cond.get(e.id);
        if (fc || c) {
          const ok = fc ? fc.ok : c.ok, kind = ok === true ? 'ok' : ok === false ? 'bad' : 'unk';
          const glyph = kind === 'ok' ? '<path d="M-3.6,0.2 L-1.1,2.8 L3.8,-2.6"></path>' : kind === 'bad' ? '<path d="M-3,-3 L3,3 M3,-3 L-3,3"></path>' : '<text y="3.6" text-anchor="middle">?</text>';
          marks.push(`<g class="cres ${kind}${fc ? ' sbxc' : ''}${F && !hi ? ' dim' : ''}" data-edge="${esc(e.id)}" transform="translate(${lx},${ly})"><circle r="8"></circle>${glyph}<title>${esc(fc ? fc.title : this._condTitle(e, c))}</title></g>`);
        }
      }
      // where a shared line splits, and where an arrow leaves it: a plain dot (joined here, not crossing)
      const jd = dots.map((dt) => `<circle class="jd split role-${esc(dt.role)}${dt.lit ? '' : ' dim'}" cx="${dt.x}" cy="${dt.y}" r="${dt.tag == null ? 3.6 : 3.2}"></circle>`);
      const drawn = out.slice(1).join('') + chev.join('') + jd.join('') + hits.join('');
      this._$.edges.innerHTML = DEFS + (V ? `<g transform="matrix(0 1 1 0 0 0)">${drawn}</g>` : drawn) + labels.join('') + marks.join('');
      this._applyTrace();
      this._edgeMid = mids;
      if (dot && !lessMotion()) this._$.edges.querySelectorAll('animateMotion').forEach((x) => { try { x.beginElement(); } catch (er) { /* no SMIL */ } });
      this._paintFlow();
      if (fl) fl.anim = false;
    }

    // tracing arrows through a shared line: pointing at a box, or selecting it, draws that box's arrows on shared
    // lines end to end on top, and fades the others on the same lines
    _busEdgesOf(key) {
      const o = this._ortho;
      if (!o || !key) return null;
      // (0.28.0) a box in a tray: its tray's arrows are its own
      const t = this._trayOf && this._trayOf.get(key);
      if (t) { const ids = o.ids.filter((id, i) => o.boxes[i][0] === t || o.boxes[i][1] === t); return ids.length ? new Set(ids) : null; }
      const ids = o.ids.filter((id, i) => (o.owners[i] || []).some(Boolean) && (o.boxes[i][0] === key || o.boxes[i][1] === key));
      return ids.length ? new Set(ids) : null;
    }
    _setTrace(ids, sticky) {
      if (sticky !== undefined) this._traceKeep = sticky ? ids : null;
      const next = ids || this._traceKeep || null;
      const same = (a, b) => (!a && !b) || (a && b && a.size === b.size && [...a].every((x) => b.has(x)));
      if (same(next, this._trace)) return;
      this._trace = next;
      this._applyTrace();
    }
    _applyTrace() {
      const svg = this._$.edges, o = this._ortho, tr = this._trace;
      if (!svg) return;
      svg.querySelectorAll('.trc').forEach((x) => x.remove());
      svg.querySelectorAll('.trdim, .trhi').forEach((x) => x.classList.remove('trdim', 'trhi'));
      const on = !!(tr && tr.size && o);
      this._$.board.classList.toggle('tracing', on);
      if (!on) return;
      const owns = new Set();
      o.ids.forEach((id, i) => { if (tr.has(id)) (o.owners[i] || []).forEach((w) => { if (w) owns.add(w); }); });
      const mates = new Set(o.ids.filter((id, i) => (o.owners[i] || []).some((w) => w && owns.has(w))));
      svg.querySelectorAll('path.e').forEach((p) => { if (mates.has(p.dataset.edge) && !tr.has(p.dataset.edge)) p.classList.add('trdim'); });
      tr.forEach((id) => {
        const p = svg.querySelector(`path.e[data-edge="${CSS.escape(id)}"]`);
        if (!p) return;
        const c = p.cloneNode(false);
        c.removeAttribute('data-edge');
        c.setAttribute('class', 'trc ' + [...p.classList].filter((x) => x.startsWith('role-')).join(' '));
        // on top of everything in its frame, letters included
        p.parentNode.appendChild(c);
      });
    }

    /* ---------- the Arrows menu: highlight modes (7.1) and filters (7.2) ---------- */
    _setHl(change) {
      const u = this._data.ui;
      u.hl = Object.assign({ mode: 'chain', depth: 0 }, u.hl || {}, change);
      this._save();
      this._applyFocus();
      this._refreshHl();
    }
    _refreshHl() { if (this._menuEl && this._menuEl.classList.contains('hlm') && this._menuAnchor) this._hlMenu(this._menuAnchor, true); }
    _hlMenu(btn, again) {
      const hl = Object.assign({ mode: 'chain', depth: 0 }, this._data.ui.hl || {}), f = this._model ? this._flt(this._model.label) : null;
      const modes = [['chain', T('chain'), T('what_sets_it_off_and')], ['up', T('upstream'), T('only_what_leads_to_it')],
        ['down', T('downstream'), T('only_what_it_leads_to')], ['both', T('both_ways'), T('upstream_and_downstream')], ['off', T('off'), T('only_the_selected_box')]];
      const tick = (on) => `<ha-icon icon="mdi:check"${on ? '' : ' style="visibility:hidden"'}></ha-icon>`;
      const html = `<div class="mtitle">${T('highlight_around_a_selected_box')}</div>${modes.map(([k, t, d]) => `<button class="mi" data-act="hl-mode" data-mode="${k}" title="${esc(d)}">${tick(hl.mode === k)}<span>${t}</span></button>`).join('')}<div class="mdepth ${['up', 'down', 'both'].includes(hl.mode) ? '' : 'off'}"><span>${T('reach')}</span>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip ${hl.depth === d ? 'on' : ''}" data-act="hl-depth" data-depth="${d}" title="${d ? T('key_2', { d: P('n_arrows_away', d), d2: d }) : T('all_the_way_key_0')}">${d || T('all')}</button>`).join('')}</div>${f ? `<div class="msep"></div><div class="mtitle">${T('show_in_this_function')}</div>${[['trigger', T('triggers_2')], ['condition', T('checked_by')], ['source', T('read_by_helper_inputs')], ['action', T('changes')], ['call', T('runs_script_calls')], ['outside', T('outside_items')], ['suggest', T('related_suggestions')]]
            .map(([k, t]) => `<button class="mi" data-act="hl-flt" data-key="${k}">${tick(f[k])}<span>${t}</span></button>`).join('')}` : ''}<div class="msep"></div><div class="mtitle">${T('arrow_style')}</div><button class="mi" data-act="hl-curved" title="${T('curved_arrows_take_the_shortest')}">${tick(this._data.ui.curved === true)}<span>${T('curved_arrows')}</span></button><div class="msep"></div><div class="mtitle">${T('live')}</div><button class="mi" data-act="hl-cond" title="${T('a_tick_or_a_cross')}">${tick(this._data.ui.condres !== false)}<span>${T('whether_each_check_passes_now')}</span></button>`;
      if (again && this._menuEl) { this._menuEl.innerHTML = html; return; }
      this._menu(btn, [], null);
      this._menuEl.classList.add('hlm');
      this._menuEl.innerHTML = html;
      this._placeMenu(this._menuEl, btn);
    }

    /* ---------- focus: causal chain through the selected item ---------- */
    _computeFocus() {
      const m = this._model, k = this._sel;
      this._focus = null; this._focusEdges = new Set(); this._focusDist = null;
      // a run or a chain from the debugger, lit step by step (9.4)
      if (m && this._lit && !k) { this._focus = new Set(this._lit.keys); this._focusEdges = new Set(this._lit.edges); return; }
      if (!m || !k || !m.nodes.has(k)) return;
      const hl = this._data.ui.hl || {};
      const r = focusSet(this._visEdges({ keepLong: true }), k, hl.mode || 'chain', hl.depth || 0);
      this._focus = new Set(r.dist.keys()); this._focusEdges = r.edges; this._focusDist = r.dist;
    }
    _select(key) {
      if (key) this._secReveal(key);
      const was = this._sel;
      this._sel = key && this._model && this._model.nodes.has(key) ? key : null;
      if (this._selFrame) this._selectFrame(null);
      // a selected box's arrows stay traced through the shared lines they're on (how a touch screen traces them)
      this._setTrace(this._sel ? this._busEdgesOf(this._sel) : null, !!this._sel);
      if (this._lit) this._clearLit(true);
      if (this._selEdge || !this._$.edgebar.hidden) { this._selEdge = null; this._$.edgebar.hidden = true; }
      this._applyFocus();
      if (this._dw.state && this._dw.state.mode === 'debug') this._renderWhy();
      if (this._sbxOn() && this._sel && !this._sel.includes(':') && this._sbx.eng.get(this._sel)) this._sbxPick(this._sel);
      // the panel keeps to the selection: a box's panel moves with it and closes when it's let go (a click or a key
      // on a box also opens it: _inspFollow(true) where those are handled)
      this._inspFollow(false, was);
    }
    _applyFocus() {
      this._computeFocus();
      const F = this._focus, into = this._secInto();
      this._els.forEach((el, k) => {
        el.classList.toggle('infold', into.has(k));
        el.classList.toggle('secport', this._secIsPort(k));
        el.classList.toggle('sel', k === this._sel);
        el.classList.toggle('now', !!this._lit && this._lit.now === k);
        el.classList.toggle('dim', !!F && !F.has(k));
        // lit boxes fade a little with distance, so the layers read at a glance
        const d = F && F.has(k) && this._focusDist ? this._focusDist.get(k) : 0;
        el.style.opacity = d > 1 ? String(Math.max(0.55, 1 - (d - 1) * 0.12)) : '';
      });
      this._drawEdges();
      this._olMark();
      this._renderNodebar();
    }
    _hover(key) {
      if (this._hov === key) return;
      const old = this._hov && this._els.get(this._hov);
      if (old) old.classList.remove('hov');
      this._hov = key;
      const el = key && this._els.get(key);
      if (el) el.classList.add('hov');
    }
    _pulse(k) {
      const el = this._els.get(k);
      if (el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
      this._live.set(k, Date.now() + 2500);
      this._drawEdges();
      this._clock.after('live', 2600, () => this._drawEdges());
    }

    // (0.37.0, the rebuild's fourth phase) A box has no floating bar: its actions are the panel's (ui/inspector.js).
    // What is drawn here is only the handle to draw an arrow from; the panel's own row of actions follows the
    // selection and the states (_inspBarRefresh).
    _renderNodebar() {
      this._positionNodebar();
      this._inspBarRefresh();
    }
    // A box's own actions, in the order they're used: [act, icon, text, off (why it's off), attributes]. A test
    // button's and a monitor's are their own; under the Sandbox lens a box has the sandbox's; otherwise Edit (Home
    // Assistant's own editor or page). Tune, History and Uses are the panel's tabs, and the rest is its More
    // (_nodeMoreItems).
    _nodeActs(n) {
      if (n.kind === 'tool') {
        const tid = `data-tid="${esc(n.tool.id)}"`, inj = n.tool.type === 'inject', full = this._full() ? null : FULL_ONLY_TEST;
        return inj
          ? [['tool-run', 'mdi:play', T('run_2'), null, tid], ['tool-edit', 'mdi:pencil-outline', T('edit_2'), full, tid], ['tool-del', 'mdi:delete-outline', T('remove'), null, tid]]
          : [['mon-clear', 'mdi:broom', T('clear'), null, tid], ['tool-del', 'mdi:delete-outline', T('remove'), null, tid]];
      }
      if (this._sbxOn()) {
        const b = [], eng = this._sbx.eng;
        if (!n.key.includes(':') && eng.get(n.key)) {
          b.push(['sbx-setbox', 'mdi:pencil-box-outline', T('sbx_set_here')]);
          // its first suggested values (0.11.2), one click each
          if (this._sbx.ins) this._sbxValOpts(n.key, '').opts.filter((o) => o.v !== (eng.get(n.key) || {}).state && !['unavailable', 'unknown'].includes(o.v)).slice(0, 3).forEach((o) => b.push(['sbx-setv', 'mdi:arrow-right-bold-circle-outline', o.v.startsWith(SBX_PRESS) ? o.l : T('sbx_set_v', { v: shorten(o.v, 16) }), null, `data-v="${esc(o.v)}" data-k="${esc(n.key)}"`]));
        }
        if (eng.items.has(n.key)) {
          b.push(['sbx-runbox', 'mdi:play', T('sbx_run_here')]);
          b.push(eng.breaks.has(n.key) ? ['sbx-break', 'mdi:pause-octagon', T('sbx_break_off')] : ['sbx-break', 'mdi:pause-octagon-outline', T('sbx_break_on')]);
        }
        if (n.key.startsWith('event:')) b.push(['sbx-firebox', 'mdi:lightning-bolt-outline', T('sbx_fire_here')]);
        if (this._canTest(n)) b.push(['test', 'mdi:flask-outline', T('sbx_test_here')]);
        return b;
      }
      const logic = n.domain === 'automation' || n.domain === 'script';
      const ent = !n.key.includes(':') || n.domain === 'device';
      const acts = [];
      if (n.kind === 'nodered') acts.push(['open', 'mdi:sitemap', T('open_in_node_red')]);
      else if (logic || n.domain === 'device') acts.push(['open', n.domain === 'device' ? 'mdi:devices' : 'mdi:open-in-new', n.domain === 'device' ? T('device') : T('open_in_ha_short')]);
      else {
        // a helper or scene with nothing to change (set up in YAML without an ID) keeps Edit, off with the reason
        // (Details is then in More)
        const ed = this._editOf(n);
        // (0.37.0b10) a helper with the board's own Edit a tab away: this one opens its settings in Home Assistant
        if (ed) acts.push(this._canTune(n) && !ed.off ? ['edit', 'mdi:open-in-new', T('open_in_ha_short'), null] : ['edit', 'mdi:pencil-outline', T('edit_2'), ed.off || null]);
        else if (ent) acts.push(['open', 'mdi:information-outline', T('details')]);
      }
      return acts;
    }
    // the box's More menu: what's used less often, only what applies to this box, in groups: understand it, try it,
    // change it, where it sits on the board, delete it
    _nodeMoreItems(n) {
      const st = this._hass.states[n.key];
      const logic = n.domain === 'automation' || n.domain === 'script';
      const ent = !n.key.includes(':') || n.domain === 'device';
      const full = this._full();
      const groups = [[], [], [], [], []];
      // why it's as it is, or what started its last run (0.26.0): first, as it's what's asked most of a box
      if (st && !n.key.includes(':') && n.kind !== 'tool') groups[0].push({ act: 'cause', icon: 'mdi:help-circle-outline', text: logic ? T('cz_why_run') : T('cz_why_state', { state: this._fmtState(n.key, st.state) }) });
      if (logic && this._itemId(n)) groups[0].push({ act: 'trace', icon: 'mdi:timeline-clock-outline', text: T('traces_2') });
      if (this._canExplainTemplate(n)) groups[0].push({ act: 'ts-inspect', icon: 'mdi:code-braces-box', text: T('ts_explain_btn') });
      if (!n.key.includes(':') || n.domain === 'device') groups[0].push({ act: 'impact', icon: 'mdi:transit-connection-variant', text: T('imp_btn') });
      // connectors on (0.30.0): where its long arrows go and come from, each one a step to that box
      const cx = this._cxOf(n.key);
      cx.slice(0, 8).forEach((c) => groups[0].push({ act: 'cx-go', data: { k: c.k }, icon: c.out ? 'mdi:arrow-expand-right' : 'mdi:arrow-collapse-right', text: c.out ? T('cx_go_to', { name: this._boxName(c.k) }) : T('cx_go_from', { name: this._boxName(c.k) }) }));
      if (cx.length > 8) groups[0].push({ icon: 'mdi:dots-horizontal', text: P('cx_more', cx.length - 8), disabled: true });
      if (!logic && n.domain !== 'device' && ent && n.kind !== 'nodered' && this._editOf(n)) groups[0].push({ act: 'open', icon: 'mdi:information-outline', text: T('details') });
      // (0.37.0) Home Assistant's own history of an entity: the panel's History tab is the board's
      if (!logic && st && !n.key.includes(':')) groups[0].push({ act: 'history', icon: 'mdi:chart-line', text: T('history_ha') });
      if (this._canTest(n)) groups[1].push({ act: 'test', icon: 'mdi:flask-outline', text: T('test_2'), disabled: !full, title: full ? undefined : FULL_ONLY_TEST });
      if (n.domain === 'automation' && st) groups[1].push(this._watching(n.key) ? { act: 'watch', icon: 'mdi:eye-off-outline', text: T('stop_watching') } : { act: 'watch', icon: 'mdi:eye-outline', text: T('watch_triggers') });
      if (/^(event|nact):/.test(n.key) || (n.key.startsWith('mqtt:') && (this._hass.config.components || []).includes('mqtt'))) groups[1].push({ act: 'monitor', icon: 'mdi:monitor-eye', text: T('monitor') });
      if (n.key.startsWith('svc:notify.') || (n.domain === 'notify' && st)) groups[1].push({ act: 'messages', icon: 'mdi:message-text-clock-outline', text: T('messages') });
      if (n.domain === 'automation' && st) groups[2].push({ act: 'toggle', icon: st.state === 'on' ? 'mdi:pause-circle-outline' : 'mdi:play-circle-outline', text: st.state === 'on' ? T('turn_off') : T('turn_on') });
      if (this._canLink(n)) groups[2].push({ act: 'connect', icon: 'mdi:vector-polyline-plus', text: T('connect'), disabled: !full, title: full ? undefined : T('drawing_arrows_needs_full_manager') });
      if (!n.key.includes(':') || n.domain === 'device') groups[2].push({ act: 'rep-box', icon: 'mdi:swap-horizontal-bold', text: T('rep_btn') });
      const kept = (this._layout(this._model.label).keep || []).includes(n.key);
      groups[3].push({ act: 'keep', icon: kept ? 'mdi:pin-off-outline' : 'mdi:pin-outline', text: kept ? T('unpin') : T('keep_in_place') });
      groups[3].push(...this._secMoreItems(n));
      if (n.kind === 'member') groups[3].push({ act: 'remove', icon: 'mdi:link-variant-off', text: T('remove') });
      else if (ent) groups[3].push({ act: 'add', icon: 'mdi:link-variant-plus', text: T('add_to_function') });
      if (full && !n.key.includes(':') && (logic || n.domain === 'scene' || this._scopeOf(n.key) === 'helpers')) groups[4].push({ act: 'delete', icon: 'mdi:delete-outline', text: T('delete_3') });
      return groups.filter((g) => g.length).reduce((out, g) => (out.length ? out.concat([{ sep: true }], g) : g), []);
    }
    _nodeMore(anchor) {
      const n = this._model && this._model.nodes.get(this._sel);
      if (!n) return;
      // what the panel doesn't show as a button
      const items = this._inspActs(n).more;
      if (items.length) this._menu(anchor, items, n.name);
    }
    _positionNodebar() {
      // the handle to draw an arrow from (7.5), on the selected box's right edge (not in the list, which has no arrows)
      const lh = this._$.lh, n = this._model && this._sel && !this._olOn() ? this._model.nodes.get(this._sel) : null;
      const show = !!n && this._full() && this._canLink(n);
      lh.hidden = !show;
      if (!show) return;
      // out by the right edge, or the bottom one top to bottom
      const v = this._view, V = this._vert();
      lh.style.left = ((V ? n.x + n.w / 2 : n.x + n.w) * v.k + v.x) + 'px'; lh.style.top = ((V ? n.y + n.h : n.y + n.h / 2) * v.k + v.y) + 'px';
    }
    // Selected frame overlay (0.23.0): only the selected frame's handles and title bar rise above .nodes (in .vp
    // screen space, fixed size at any zoom); the frame body stays in .frames so clicks inside still hit boxes
    _selFrameObj() {
      const m = this._model, L = m && this._layout(m.label);
      return this._selFrame && L ? L.frames.find((x) => x.id === this._selFrame) || null : null;
    }
    _selectFrame(id) {
      const m = this._model, L = m && this._layout(m.label);
      const f = id && L && !this._ver ? L.frames.find((x) => x.id === id) || null : null;
      const next = f ? f.id : null;
      if (!next && !this._selFrame) return;
      if (next && this._sel) this._select(null);
      if (next) {
        if (this._lit) this._clearLit(true);
        if (this._selEdge || !this._$.edgebar.hidden) { this._selEdge = null; this._$.edgebar.hidden = true; }
      }
      if (next !== this._selFrame) this._frameAlone = false;
      this._selFrame = next;
      this._$.frames.querySelectorAll('.frame').forEach((el) => el.classList.toggle('sel', el.dataset.fid === next));
      this._renderFrameOv();
    }
    _toggleFrameAlone() {
      if (!this._selFrame) return;
      this._frameAlone = !this._frameAlone;
      this._renderFramebar();
    }
    _renderFrameOv() {
      const f = this._selFrameObj(), ov = this._$.frameov, bar = this._$.framebar;
      if (!f || this._ver) { ov.hidden = true; bar.hidden = true; return; }
      const id = esc(f.id);
      const handles = this._secRect(f) !== f ? [] : [
        ['nw', T('frame_h_nw')], ['n', T('frame_h_n')], ['ne', T('frame_h_ne')], ['e', T('frame_h_e')],
        ['se', T('frame_h_se')], ['s', T('frame_h_s')], ['sw', T('frame_h_sw')], ['w', T('frame_h_w')],
      ];
      this._put(ov, `<div class="foutline"></div>` + handles.map(([d, lbl]) => `<button type="button" class="fh fh-${d}" data-dir="${d}" data-fid="${id}" aria-label="${esc(lbl)}" title="${esc(lbl)}"></button>`).join(''));
      this._renderFramebar();
    }
    _renderFramebar() {
      const f = this._selFrameObj(), bar = this._$.framebar;
      if (!f) { bar.hidden = true; return; }
      const id = esc(f.id), alone = !!this._frameAlone, folded = this._secRect(f) !== f;
      // (0.23.1) laid out as the box's bar: the frame's name to drag it by, what to do with what's inside, then
      // its own actions as icons
      this._put(bar, `<div class="fbdrag" data-fid="${id}" title="${esc(T('frame_drag_t'))}"><ha-icon icon="mdi:drag-vertical"></ha-icon><span class="fbtitle" data-fid="${id}">${esc(f.title)}</span></div>`
        + `<span class="nbsep"></span>`
        + (folded ? '' : `<button type="button" data-act="frame-arrange" data-fid="${id}" title="${esc(T('frame_arrange_t'))}"><ha-icon icon="mdi:auto-fix"></ha-icon><span>${T('frame_arrange')}</span></button>`
        + `<button type="button" data-act="frame-alone" aria-pressed="${alone}" class="${alone ? 'on' : ''}" title="${esc(T('frame_alone_t'))}"><ha-icon icon="mdi:cursor-move"></ha-icon><span>${T('frame_alone')}</span></button>`)
        + this._secBarHtml(f)
        + `<span class="nbsep"></span>`
        + `<button type="button" class="fbic" data-act="frame-rename" aria-label="${esc(T('rename_frame'))}" title="${esc(T('rename_frame'))}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`
        + `<button type="button" class="fbic" data-act="fdel" data-fid="${id}" aria-label="${esc(T('delete_frame_keeps_what_is'))}" title="${esc(T('delete_frame_keeps_what_is'))}"><ha-icon icon="mdi:delete-outline"></ha-icon></button>`);
      this._positionFrame();
    }
    _positionFrame() {
      const f0 = this._selFrameObj(), ov = this._$.frameov, bar = this._$.framebar;
      if (!f0 || this._ver) { ov.hidden = true; bar.hidden = true; return; }
      const v = this._view, f = this._secRect(f0);
      const x0 = f.x * v.k + v.x, y0 = f.y * v.k + v.y;
      const x1 = (f.x + f.w) * v.k + v.x, y1 = (f.y + f.h) * v.k + v.y;
      const w = x1 - x0, h = y1 - y0, mx = x0 + w / 2, my = y0 + h / 2;
      ov.hidden = false;
      const out = ov.querySelector('.foutline');
      if (out) { out.style.left = x0 + 'px'; out.style.top = y0 + 'px'; out.style.width = w + 'px'; out.style.height = h + 'px'; out.style.borderRadius = Math.max(2, Math.round(12 * v.k)) + 'px'; }
      const pos = { nw: [x0, y0], n: [mx, y0], ne: [x1, y0], e: [x1, my], se: [x1, y1], s: [mx, y1], sw: [x0, y1], w: [x0, my] };
      ov.querySelectorAll('.fh').forEach((el) => {
        const d = el.dataset.dir, p = pos[d];
        if (!p) return;
        el.hidden = ((d === 'n' || d === 's') && w < 56) || ((d === 'e' || d === 'w') && h < 56);
        el.style.left = p[0] + 'px'; el.style.top = p[1] + 'px';
      });
      bar.hidden = false;
      const W = this._openWidth(), H = this._$.vp.clientHeight;
      bar.style.maxWidth = Math.max(160, W - 12) + 'px';
      bar.style.left = '0px';
      const bw = bar.offsetWidth, bh = bar.offsetHeight;
      bar.style.left = Math.max(6, Math.min(x0, W - bw - 6)) + 'px';
      bar.style.top = Math.max(bh + 6, Math.min(y0 - 14, H - 6)) + 'px';
    }
    _frameBorderAt(e) {
      const m = this._model, L = m && this._layout(m.label);
      if (!L || !L.frames.length) return null;
      const r = this._$.vp.getBoundingClientRect(), v = this._view, B = 10;
      const px = e.clientX - r.left, py = e.clientY - r.top;
      for (let i = L.frames.length - 1; i >= 0; i--) {
        const f = L.frames[i], d = this._secRect(f);
        const x0 = d.x * v.k + v.x, y0 = d.y * v.k + v.y, x1 = (d.x + d.w) * v.k + v.x, y1 = (d.y + d.h) * v.k + v.y;
        const inOuter = px >= x0 - B && px <= x1 + B && py >= y0 - B && py <= y1 + B;
        const inInner = px > x0 + B && px < x1 - B && py > y0 + B && py < y1 - B;
        if (inOuter && !inInner) return f;
      }
      return null;
    }
    _applyFrameResize(f, dir, ox, oy, ow, oh, dx, dy) {
      const MIN_W = 200, MIN_H = 120;
      if (dir.includes('e')) { f.x = ox; f.w = Math.max(MIN_W, Math.round(ow + dx)); }
      if (dir.includes('w')) { const w = Math.max(MIN_W, Math.round(ow - dx)); f.x = ox + ow - w; f.w = w; }
      if (dir.includes('s')) { f.y = oy; f.h = Math.max(MIN_H, Math.round(oh + dy)); }
      if (dir.includes('n')) { const h = Math.max(MIN_H, Math.round(oh - dy)); f.y = oy + oh - h; f.h = h; }
    }
    _resizeFrameBy(f, dir, dx, dy) {
      const label = this._model.label, before = this._snap(label);
      this._applyFrameResize(f, dir, f.x, f.y, f.w, f.h, dx, dy);
      const fel = this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
      if (fel) { fel.style.left = f.x + 'px'; fel.style.top = f.y + 'px'; fel.style.width = f.w + 'px'; fel.style.height = f.h + 'px'; }
      this._positionFrame();
      this._save();
      this._layoutStep(label, before, T('resize_frame'));
    }
    _frameKey(e) {
      if (!this._selFrame || !this._model || this._ver || !this._$.modal.hidden || this._menuEl) return false;
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return false;
      const f = this._selFrameObj();
      if (!f) return false;
      const t = e.composedPath()[0], fh = t && t.classList && t.classList.contains('fh') ? t.dataset.dir : null;
      const step = 20;
      const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
      const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
      if (e.shiftKey || fh) {
        e.preventDefault(); e.stopPropagation();
        this._resizeFrameBy(f, fh || 'se', dx, dy);
        return true;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        const label = this._model.label, before = this._snap(label);
        f.x = Math.round(f.x + dx); f.y = Math.round(f.y + dy);
        const fel = this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (fel) { fel.style.left = f.x + 'px'; fel.style.top = f.y + 'px'; }
        this._positionFrame();
        this._save();
        this._layoutStep(label, before, T('move_frame'));
        return true;
      }
      return false;
    }
    _renameFrame(id) {
      const fid = id || this._selFrame;
      if (!fid || !this._model || this._ver) return;
      const f = this._layout(this._model.label).frames.find((x) => x.id === fid);
      if (!f) return;
      const span = this._$.framebar.querySelector(`.fbtitle[data-fid="${f.id}"]`) || this._$.frames.querySelector(`.ftitle[data-fid="${f.id}"]`);
      if (!span) return;
      const inp = document.createElement('input');
      inp.className = 'ftin'; inp.value = f.title; inp.dataset.fid = f.id; inp._before = this._snap(this._model.label);
      span.replaceWith(inp); inp.focus(); inp.select();
    }

    _setEmpty() {
      const e = this._$.empty;
      e.classList.remove('wel');
      this._$.board.classList.toggle('firstrun', !this._data.functions.length);
      if (!this._data.functions.length) {
        e.hidden = false;
        e.classList.add('wel');
        e.innerHTML = `<div class="welcome"><ha-icon icon="mdi:sitemap-outline"></ha-icon><h2>${T('welcome_to_functions')}</h2><p>${T('a_function_is_everything_that')}</p><ol><li><b>${T('import_2')}</b> ${T('finds_the_functions_already_in')}</li><li>${T('or_start_a')} <b>${T('new_function_3')}</b> ${T('and_build_it_with_home')}</li><li>${T('open_a_function_to_see')}</li></ol><div class="wbtns"><button class="primary" data-act="import">${T('import_from_my_setup')}</button><button data-act="newfn">${T('new_function_2')}</button></div><p class="wdocs"><a class="lnk" href="${esc(docUrl('getting-started'))}" target="_blank" rel="noopener">${T('help_welcome')}</a></p><p class="safe"><ha-icon icon="mdi:shield-check-outline"></ha-icon><span>${this._full()
            ? T('a_function_is_a_home_2')
            : T('a_function_is_a_home')}</span></p></div>`;
        return;
      }
      if (this._model && !this._visibleKeys().size) {
        e.hidden = false;
        e.innerHTML = `<div><b>${T('nothing_in_this_function_yet')}</b><br>${T('add_pieces_with_automation_script')}</div>`;
        return;
      }
      e.hidden = true;
    }

    _renderHeader() {
      const vb = this._$.tools && this._$.tools.querySelector('[data-act="lens"][data-v="versions"]');
      if (vb) vb.hidden = !this._verOK();
      const l = this._labelMap.get(this._data && this._data.ui.current);
      const t = this._$.title;
      const pt = this._page && this._pageTitle(this._page.page);
      this._$.urtop.hidden = !!pt;
      this._$.viewsw.hidden = !!pt || !l;
      if (pt) { this._put(t, `<ha-icon icon="${esc(pt.icon)}"></ha-icon><div class="tt"><h1 class="ttl">${esc(pt.text)}</h1></div>`); this._$.tools.hidden = true; return; }
      if (!l) { this._put(t, `<span class="muted">${T('functions')}</span>`); this._$.tools.hidden = true; return; }
      this._$.tools.hidden = false;
      this._olSwitch();
      this._put(t, `<ha-icon icon="${esc(l.icon || 'mdi:puzzle-outline')}" style="color:${cssColor(l.color)}"></ha-icon><div class="tt"><div class="ttl">${esc(l.name)}</div>${l.description ? `<div class="desc">${esc(l.description)}</div>` : ''}</div>${this._full() ? '' : `<button class="modechip" data-act="mode-info" title="${T('mode_chip_t')}"><ha-icon icon="mdi:shield-lock-outline"></ha-icon><span>${T('mode_organise')}</span></button>`}<button class="ib" data-act="fn-menu" data-label="${esc(l.label_id)}" title="${T('hide_or_delete_this_function')}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button><span class="hbrk"></span><span class="hchips">${this._offChip()}${this._probChip()}</span>`);
      this._renderPause();
    }

    _isOn(id) { const st = this._hass.states[id]; return !!st && st.state === 'on'; }
    // (0.37.2, N46) on, off, or neither (null: unavailable, unknown, no state): one that is neither isn't counted as off
    _onOff(id) { const st = this._hass.states[id]; return st && st.state === 'on' ? true : st && st.state === 'off' ? false : null; }
    _pauseState() {
      const m = this._model;
      if (!m) return null;
      const ids = [...m.nodes.values()].filter((n) => n.kind === 'member' && n.domain === 'automation').map((n) => n.key);
      const L = this._layout(m.label), paused = Array.isArray(L.paused) ? L.paused : null;
      if (!ids.length && !paused) return null;
      return { ids, total: ids.length, on: ids.filter((id) => this._isOn(id)).length, paused };
    }
    // (0.37.0b8) How many of the open function's automations are off, beside its name, in the words its Home card uses:
    // a count, never "paused" (that word is the board's own Pause, which the toolbar's button says). Only automations
    // Home Assistant has a state for; not in a version tab, which shows what was saved, not what is on now.
    _offState() {
      const p = this._ver ? null : this._pauseState();
      if (!p) return null;
      // (0.37.2, N46) one unavailable is neither: said apart, not counted as off
      const ids = p.ids.filter((id) => this._hass.states[id]), known = ids.filter((id) => this._onOff(id) != null);
      const off = known.filter((id) => !this._onOff(id)), na = ids.filter((id) => this._onOff(id) == null);
      return off.length || na.length ? { n: known.length, off, na } : null;
    }
    // (0.37.0) where the function's automations stand (lib/home.js onState) against what is defined for them: all on,
    // the board's own Pause, or the version the function was last saved as or made from (which says which were on)
    _onNow() {
      const p = this._ver ? null : this._pauseState();
      if (!p) return null;
      const now = {}, label = this._model.label, ref = this._onRef && this._onRef.label === label ? this._onRef : null;
      p.ids.forEach((id) => { if (this._hass.states[id]) now[id] = this._onOff(id); });
      // (ids: the ones on or off, what Pause, Resume and the choices act on; one unavailable is left alone)
      return Object.assign(onState(now, p.paused, ref && ref.on), { ids: Object.keys(now).filter((k) => now[k] != null), ref, label });
    }
    // ... that version, read once it's needed (some are off) and again after a version is saved, made active or deleted
    async _onRefLoad(label) {
      if (this._onRefBusy === label) return;
      this._onRefBusy = label;
      const ref = { label, id: null, name: '', on: null };
      try {
        const { vs, made } = await this._verListAll(label), v = (made && vs.find((x) => x.id === made.id)) || vs[vs.length - 1] || null;
        // (0.37.1, N35) by the entity ids they have now: one renamed since is still the version's
        if (v) Object.assign(ref, { id: v.id, name: v.name, on: snapOn(await this._verSnapOf(label, v), (k, it) => this._liveOf(k, it)) });
      } catch (e) { /* its calls reported their own failure: there is no version to go by */ }
      this._onRefBusy = null;
      this._onRef = ref;
      if (this._model && this._model.label === label) this._renderPause();
    }
    _onRefDrop(label) { if (this._onRef && this._onRef.label === label) { this._onRef = null; this._renderPause(); } }
    _offSig(o, s) { return o ? o.off.length + '/' + o.n + '/' + o.na.length + (s && s.state === 'saved' ? '/' + s.ref.id + '/' + s.added : '') : ''; }
    _offChip() {
      const o = this._offState(), s = o && this._onNow(), saved = !!s && s.state === 'saved';
      const words = o ? offWords(o.off.length, o.n, o.na.length) + (saved ? T('off_as_saved') + (s.added ? P('off_as_saved_new', s.added) : '') : '') : '';
      const short = !o ? '' : !o.off.length ? P('home_na', o.na.length) : o.off.length >= o.n ? T('off_short_all') : T('off_short', { k: o.off.length, n: o.n });
      return `<span class="offslot" data-sig="${esc(this._offSig(o, s))}">${o ? `<button class="offchip" data-act="off-list" aria-haspopup="menu" data-short="${esc(short)}" title="${esc(saved ? T('off_chip_saved_t', { name: s.ref.name }) : T('off_chip_t'))}"><ha-icon icon="mdi:power-off"></ha-icon><span>${esc(words)}</span></button>` : ''}</span>`;
    }
    // ... kept in step as automations are turned on and off (from _renderPause, which every state change reaches)
    _renderOff() {
      const slot = this._$.title.querySelector('.offslot');
      if (!slot) return;
      const o = this._offState(), sig = this._offSig(o, o && this._onNow());
      if (slot.dataset.sig !== sig) slot.outerHTML = this._offChip();
      // (0.37.0rc3) the Versions panel says whether on and off are as the active version has them: it follows too
      this._verOnFollow();
    }
    // which they are: a menu, each one going to its box
    _offList(el) {
      const o = this._offState();
      if (o) this._menu(el, o.off.map((id) => ({ act: 'off-pick', icon: 'mdi:robot-off-outline', text: this._boxName(id), data: { k: id } }))
        .concat(o.na.map((id) => ({ act: 'off-pick', icon: 'mdi:help-circle-outline', text: T('off_na_item', { name: this._boxName(id) }), data: { k: id } }))), T('off_menu'));
    }
    // The toolbar's button says what can be done from where the automations stand: Pause while they are all on (or as
    // a saved version has them, with some on); Resume only while the board's own Pause holds, since that is the one
    // thing Resume can mean; otherwise (some off in no arrangement anyone defined, or all off with no Pause) it says so
    // and opens the choices.
    _pauseMode(s) { return s.state === 'paused' ? 'resume' : s.state === 'on' || (s.state === 'saved' && s.on > 0) ? 'pause' : 'menu'; }
    _renderPause() {
      const b = this._$.pause, s = this._onNow();
      // which version to go by is read once some are off
      if (s && s.off && !s.ref) this._onRefLoad(s.label);
      this._renderOff();
      if (!s || !s.n) { b.hidden = true; return; }
      b.hidden = false;
      if (b.dataset.confirm) return;
      const mode = this._pauseMode(s), sig = [mode, s.on, s.n, s.back.length, s.state, s.ref ? s.ref.id : ''].join('/');
      if (b.dataset.sig === sig) return;
      b.dataset.sig = sig;
      const icon = mode === 'resume' ? 'mdi:play-circle-outline' : mode === 'pause' ? 'mdi:pause-circle-outline' : s.on ? 'mdi:circle-half-full' : 'mdi:power-off';
      b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${mode === 'resume' ? T('resume_2') : mode === 'pause' ? T('pause') : s.on ? T('on_partly') : T('on_none')}</span>`;
      if (mode === 'menu') b.setAttribute('aria-haspopup', 'menu'); else b.removeAttribute('aria-haspopup');
      b.dataset.mode = mode;
      b.title = mode === 'resume' ? T('turn_back_on_the_that', { count: P('n_automations', s.back.length) })
        : mode === 'menu' ? (s.on ? T('on_partly_t', { on: s.on, n: s.n }) : T('on_none_t'))
          : T('turn_off_the_that_are', { on: P('n_automations', s.on) });
    }
    // the choices when the automations are in no defined arrangement: each one a step Undo takes back
    _onMenu(b, s) {
      const items = [], to = s.toRef;
      if (s.off) items.push({ act: 'on-all', icon: 'mdi:play-circle-outline', text: P('on_m_all', s.off) });
      if (to && (to.on.length || to.off.length)) items.push({ act: 'on-ref', icon: 'mdi:history', text: to.on.length && to.off.length ? T('on_m_ref_both', { name: s.ref.name, on: to.on.length, off: to.off.length }) : to.on.length ? T('on_m_ref_on', { name: s.ref.name, n: to.on.length }) : T('on_m_ref_off', { name: s.ref.name, n: to.off.length }) });
      if (s.back.length && s.back.length !== s.off) items.push({ act: 'on-back', icon: 'mdi:play-circle-outline', text: P('on_m_back', s.back.length) });
      if (s.on) items.push({ act: 'on-pause', icon: 'mdi:pause-circle-outline', text: P('on_m_pause', s.on) });
      if (s.state !== 'saved') items.push({ sep: true }, { act: 'on-save', icon: 'mdi:content-save-outline', text: T('on_m_save') });
      this._menu(b, items, T('on_menu', { on: s.on, n: s.n }));
    }
    async _onDo(what, to) {
      this._closeMenu();
      const s = this._onNow(), label = s && s.label;
      if (!s) return;
      if (what === 'save') { this._openVersions(); return; }
      if (this._sbxOn()) { this._toast(T('sbx_no_pause')); return; }
      const name = this._fnName(label), L0 = this._layout(label), was = Array.isArray(L0.paused) ? L0.paused.slice() : null;
      const onNow = s.ids.filter((id) => this._isOn(id)), offNow = s.ids.filter((id) => !this._isOn(id));
      let on = [], off = [], paused = null, text = '', done = '';
      if (what === 'all') { on = offNow; text = T('on_all_step', { name }); done = T('turned_on', { total: P('n_automations', on.length) }); }
      else if (what === 'ref' && s.toRef) { on = s.toRef.on; off = s.toRef.off; text = T('on_ref_step', { name, version: s.ref.name }); done = T('on_ref_done', { version: s.ref.name }); }
      // (0.37.0rc3) as a version named by the Versions panel has them (the active one, whose on and off alone differ)
      else if (what === 'ver' && to) { on = to.on; off = to.off; text = T('on_ref_step', { name, version: to.name }); done = T('on_ref_done', { version: to.name }); }
      else if (what === 'back') { on = s.back; text = T('resume', { name }); done = T('resumed_back_on', { count: P('n_automations', on.length) }); }
      else if (what === 'pause') { off = onNow; paused = [...new Set(s.back.concat(onNow))]; text = T('pause_2', { name }); done = T('paused_off_until_you_resume', { count: P('n_automations', off.length) }); }
      else return;
      const set = (v) => { const L = this._liveLayout(label); if (v && v.length) L.paused = v; else delete L.paused; this._save(); };
      // (recorded by the gateway: Undo turns back on and off only what this changed)
      // (0.37.1, N30, N40) what is kept and said is what each automation did. The first half done and the second
      // refused, an answer that never came, one of a group that didn't switch: each is a step with its Undo, and the
      // list of what Pause turned off is what was in fact turned off. Before, the step was recorded only when both
      // calls had answered, so a half done had no Undo and the button could say Paused for automations still on.
      const rec = this._rec();
      let err = null;
      const unsent = [];
      // (0.37.1, a third review: 06) each half is sent whatever became of the other (a lost answer to turning some on
      // skipped turning the rest off), unless nothing may be written at all (no snapshot, the mode)
      const run = async (svc, ids) => {
        if (!ids.length) return;
        if (err && ['no_snapshot', 'not_allowed'].includes(err.code)) { unsent.push(...ids); return; }
        try { await rec.service('automation', svc, {}, { entity_id: ids }); } catch (e) { if (!err) err = e; }
      };
      await run('turn_on', on);
      await run('turn_off', off);
      // (all of them switched is all of it done, whether or not the answer came: their states say so) and it is told
      // from the whole of what was asked, each automation as it is now: one never sent, or not switched, is not done
      const stateOf = (id) => (this._hass.states[id] || {}).state;
      const miss = on.filter((id) => stateOf(id) === 'off').concat(off.filter((id) => stateOf(id) === 'on'));
      const sw = this._switchDid(rec);
      sw.not = [...new Set(sw.not.concat(miss))];
      const all = !miss.length && !unsent.length && (!err || err.code === 'unknown_outcome');
      const now = what === 'pause' ? [...new Set(s.back.concat(off.filter((id) => stateOf(id) === 'off')))] : all ? null : (was || []).filter((id) => !this._isOn(id));
      set(now);
      const kept = this._keep(rec, { label, text, onUndo: () => set(was), onRedo: () => set(all ? paused : now) });
      if (all) this._toast(done);
      else this._toast(this._switchSaid(sw, err), kept ? [{ text: T('undo'), fn: () => this._undoThis(kept) }] : undefined);
      delete this._$.pause.dataset.sig; this._renderPause();
    }
    // (0.37.1) what a change set's switching of automations came to: which were turned on, which off, which were
    // asked and didn't switch (rec.switches, from the Recorder looking at each one's state afterwards)
    _switchDid(rec) {
      const on = [], off = [], not = [];
      rec.switches.forEach((x) => { (x.to === 'on' ? on : off).push(...x.switched); not.push(...x.not); });
      return { on, off, not: [...new Set(not)], n: on.length + off.length };
    }
    // ... in words, when it wasn't all of them
    _switchSaid(sw, err) {
      const first = sw.not.slice(0, 3).map((id) => this._nameOf(id)).join(', '), names = sw.not.length > 3 ? T('and_more_2', { names: first, n: sw.not.length - 3 }) : first;
      const unsure = !!err && err.code === 'unknown_outcome';
      return [P('on_part', sw.n, { total: sw.n + sw.not.length }), sw.not.length ? T('on_part_not', { names }) : '', unsure ? T('on_part_unsure') : err ? errText(err.cause || err) : ''].filter(Boolean).join(' ');
    }
    _pause(b) {
      const s = this._onNow();
      if (!s) return;
      const mode = this._pauseMode(s);
      if (mode === 'menu') { this._onMenu(b, s); return; }
      if (this._sbxOn()) { this._toast(T('sbx_no_pause')); return; }
      // (0.37.1) both are _onDo's: one way to switch a function's automations, recorded as what each did
      if (mode === 'resume') this._twoStep(b, T('turn_on_2', { count: P('n_automations', s.back.length) }), () => this._onDo('back'));
      else this._twoStep(b, T('turn_off_and_stop_runs', { count: P('n_automations', s.ids.filter((id) => this._isOn(id)).length) }), () => this._onDo('pause'));
    }

    _renderLegend() {
      const u0 = (this._data && this._data.ui) || { legend: false, outside: true, suggest: true };
      const u = this._model ? Object.assign({}, u0, this._flt(this._model.label)) : u0;
      const open = this._compact ? !!this._legendOpen : u.legend;
      const line = (cls) => `<svg width="38" height="10"><path class="${cls}" d="M4,5 L30,5"></path><path class="ah ${cls}" d="M30,1 L37,5 L30,9 z"></path>${cls === 'role-trigger' ? '<circle class="ah trig" cx="4" cy="5" r="3.5"></circle>' : ''}</svg>`;
      this._put(this._$.legend, `<button class="lgt" data-act="legend"><ha-icon icon="mdi:map-legend"></ha-icon>${open ? T('hide_key') : T('key')}</button>`
        + (open ? `<div class="lg">${line('role-trigger')}<span>${T('triggers')}</span>${line('role-condition')}<span>${T('is_checked_or_read_by')}</span>${line('role-action')}<span>${T('changes_2')}</span>${line('role-call')}<span>${T('runs_script_call')}</span>${line('role-source')}<span>${T('is_read_by_a_helper')}</span>${line('loop')}<span>${T('loop_can_retrigger_itself')}</span>${line('role-tool')}<span>${T('a_test_button_or_a')}</span>`
          + `<svg width="38" height="14"><path d="M4,3 L16,3 L16,11 L30,11"></path><path d="M16,3 L30,3"></path><circle cx="16" cy="3" r="2.6" style="fill:var(--fb-edge)"></circle></svg><span>${T('one_line_that_branches_dot')}</span>`
          + `<svg width="38" height="14"><path d="M19,1 L19,13"></path><path d="M4,8 L15,8 A4,4 0 0 1 23,8 L34,8"></path></svg><span>${T('crosses_without_meeting')}</span>`
          + `<svg width="38" height="14"><path d="M4,7 L34,7"></path><path class="ah" d="M15,7 L23,2.5 L23,11.5 z"></path></svg><span>${T('runs_back')}</span></div><div class="lgn"><span class="sw dashed"></span>${T('related_not_in_this_function')}<br><span class="sw pill"></span>${T('outside_item_it_touches')}<br><span class="sw st amber"></span>${T('unavailable')}<span class="sw st red"></span>${T('last_run_failed')}<span class="sw st blue"></span>${T('running')}<br><span class="cres-k ok">✓</span><span class="cres-k bad">✕</span> ${T('a_check_passes_or_fails')}${u.lookups ? `<br><ha-icon class="lgi" icon="mdi:table-search"></ha-icon> ${T('key_lookups')}` : ''}${u.connectors ? `<br><ha-icon class="lgi" icon="mdi:arrow-expand-right"></ha-icon><ha-icon class="lgi" icon="mdi:arrow-collapse-right"></ha-icon> ${T('key_connectors')}` : ''}<br><span class="sw dashed2"></span>${T('simulated_state')}${this._sbxOn() ? `<br><span class="sw sbk"></span>${T('sbx_changed_key')}<br><span class="sw sbg"></span>${T('sbx_ghost_key')}` : ''}</div>` : ''));
    }

    /* ---------- view ---------- */
    _applyView() {
      const v = this._view;
      this._$.world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
      this._$.vp.style.backgroundSize = `${22 * v.k}px ${22 * v.k}px`;
      this._$.vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
      this._positionNodebar();
      this._positionFrame();
    }
    _saveView() {
      this._clock.after('view', 800, () => {
        if (!this._model) return;
        const u = this._data.ui;
        (u.views = u.views || {})[this._viewKey(this._model.label)] = { x: Math.round(this._view.x), y: Math.round(this._view.y), k: +this._view.k.toFixed(3) };
        this._save();
      });
    }
    _zoomAt(cx, cy, f) {
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      const k = Math.min(2.5, Math.max(0.15, v.k * f)), px = cx - r.left, py = cy - r.top, s = k / v.k;
      v.x = px - (px - v.x) * s; v.y = py - (py - v.y) * s; v.k = k;
      this._fitNext = null;
      this._applyView();
      this._saveView();
    }
    _zoomCenter(f) { const r = this._$.vp.getBoundingClientRect(); this._zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); }
    _center() {
      const r = this._$.vp.getBoundingClientRect(), v = this._view;
      return { x: (r.width / 2 - v.x) / v.k, y: (r.height / 2 - v.y) / v.k };
    }
    // Fit cycles when a system is too wide to read whole: the readable fit (60% or more), then everything (down to 25%)
    _fitPress() { this._fit({ all: this._fitNext === 'all' }); }
    _fit(opt = {}, tries = 0) {
      const m = this._model;
      if (!m || !this.isConnected) return;
      const r = this._$.vp.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) { if (tries < 20) this._clock.after('fit', 250, () => this._fit(opt, tries + 1)); return; }
      const L = this._layout(m.label), vis = this._visibleKeys();
      const boxes = [...vis].map((k) => m.nodes.get(k)).map((n) => [n.x, n.y, n.x + n.w, n.y + n.h])
        .concat(L.frames.map((f) => [f.x, f.y, f.x + f.w, f.y + f.h]))
        .concat(L.notes.map((n) => [n.x, n.y, n.x + (n.w || 240), n.y + 120]));
      if (!boxes.length) { this._view = { x: 40, y: 40, k: 1 }; this._applyView(); return; }
      const pad = 60, MIN = opt.all ? 0.25 : 0.6;
      // the open Key covers the board's left side: the function is fitted in what's left
      const lg = this._$.legend.querySelector('.lg') ? this._$.legend.getBoundingClientRect() : null;
      const lw = lg && !this._compact ? Math.max(0, lg.right - r.left) : 0;
      const W = r.width - lw;
      const bbox = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
      let [x0, y0, x1, y1] = bbox(boxes);
      const tooBig = (b) => (b[2] - b[0]) * 0.6 > W - pad * 2 || (b[3] - b[1]) * 0.6 > r.height - pad * 2;
      const whole = [x0, y0, x1, y1];
      if (!opt.all && vis.size && tooBig(whole)) {
        // too big to show whole at a readable zoom: frame the boxes themselves rather than far-off frames and notes
        [x0, y0, x1, y1] = bbox(boxes.slice(0, vis.size));
      }
      const kf = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (r.height - pad * 2) / Math.max(1, y1 - y0));
      const k = Math.min(1.2, Math.max(MIN, kf));
      // what the next press does: show everything when this fit cut something off, else the readable fit again
      this._fitNext = !opt.all && tooBig(whole) ? 'all' : null;
      const fb = this._$.vp.querySelector('[data-act="fit"]');
      if (fb) fb.title = this._fitNext === 'all' ? T('zoom_out_to_show_everything') : opt.all ? T('back_to_a_readable_size') : T('fit_everything');
      if (opt.all) this._fitNext = 'readable';
      const x = lw + ((x1 - x0) * k <= W - pad * 2 ? (W - (x1 - x0) * k) / 2 - x0 * k : pad - x0 * k);
      const y = (y1 - y0) * k <= r.height - pad * 2 ? (r.height - (y1 - y0) * k) / 2 - y0 * k : pad - y0 * k;
      this._view = { k, x, y };
      this._applyView();
      this._saveView();
    }
    // Auto-arrange: every box goes where the automatic layout puts it, boxes you moved by hand included, except
    // those you chose to keep in place
    _arrangeData(label) {
      const L = this._layout(label), keep = new Set(L.keep || []), nodes = {};
      const m = this._model;
      // (0.30.0) with only folded sections, they're laid out as boxes with the rest (_place, after this), their pieces
      // kept where they are in them
      const folded = m && m.label === label ? this._secFoldedIds() : new Set();
      if ((L.frames || []).length && L.frames.every((f) => folded.has(f.id))) {
        const into = this._secInto();
        Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k) || into.has(k)) nodes[k] = p; });
        L.nodes = nodes;
        this._secArranged = true;
        return;
      }
      // (0.23.1) with frames on the open function, Arrange keeps each framed box in its frame
      if ((L.frames || []).length && m && m.label === label) { this._arrangeFramed(L, keep); return; }
      Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k)) nodes[k] = p; });
      L.nodes = nodes;
    }
    // the boxes on the board as they are now, and the arrows between the ones laid out (not test boxes)
    _boxesNow() {
      const m = this._model, vis = [...this._visibleKeys()].filter((k) => !k.startsWith('tool:'));
      return vis.map((k) => { const n = m.nodes.get(k); return { k, x: n.x, y: n.y, w: n.w, h: n.h }; });
    }
    // into (0.30.0): boxes standing for others (a folded section's box for its pieces), their arrows merged
    _layOut(keys, into) {
      const m = this._model, L = this._layout(m.label), E0 = this._visEdges({ layout: true }).filter((e) => e.role !== 'tool');
      const ks = new Set(keys), E = into && into.size ? this._secMerge(E0, into) : E0;
      return this._layered(keys, E.filter((e) => ks.has(e.from) && ks.has(e.to)), L.dir === 'down');
    }
    // (0.28.0) bundles: boxes wired exactly alike, shown together in a tray with one arrow for each link they share
    _bundleOn() { return !!this._model && this._flt(this._model.label).bundles !== false; }
    _bundlesOf(keys, edges) { return this._bundleOn() ? findBundles(keys.filter((k) => !k.startsWith('tool:')), edges.filter((e) => e.role !== 'tool')) : []; }
    // the automatic layout with each bundle laid out as one box (its tray, its boxes in a grid in it), its boxes then
    // put in their places
    _layered(keys, edges, vert) {
      const c = this._layCall(keys, edges, vert), key = jobKey(c.job);
      // (0.37.0) kept by what it was worked out from: the same boxes, arrows, sizes and switches are not laid out twice
      const r = this._lays.get(key) || this._lays.set(key, layRun(c.job));
      return c.done(layUnpack(r));
    }
    // the layout a call comes to, as a job (lib/laywork.js), and what to make of its answer
    _layCall(keys, edges, vert) {
      const m = this._model, size = (k) => m.nodes.get(k) || this._secSize(k), kind = (k) => (m.nodes.has(k) ? this._kindHead(k) : ''), B = this._bundlesOf(keys, edges);
      if (!B.length) return { job: layPack(keys, edges, size, kind, vert), done: (auto) => auto };
      const G = bundledGraph(keys, edges, B), grids = new Map(B.map((b) => [b.id, trayGrid(b.members, size, vert)]));
      return {
        job: layPack(G.keys, G.edges, (k) => grids.get(k) || size(k), (k) => (grids.has(k) ? '' : kind(k)), vert),
        done: (auto) => {
          B.forEach((b) => {
            const p = auto.get(b.id), g = grids.get(b.id);
            if (p) b.members.forEach((k) => { const [gx, gy] = g.at.get(k); auto.set(k, { x: p.x + gx, y: p.y + gy }); });
          });
          return auto;
        },
      };
    }
    // ---- big functions: the layout worked out off the page first (0.37.0)
    // the worker may be used (it hasn't failed here; a test can say never, or always for a small function too)
    _offOn() { return !this._off.broken && this._offMode !== 'never'; }
    _layIsBig(job) { return this._offMode === 'always' || layBig(job); }
    _routeIsBig(job) { return this._offMode === 'always' || routeBig(job); }
    // a job's layout asked of the worker, unless it is kept, small, or already on its way: a promise that it's kept
    // (the page's own call then finds it), or null when there is nothing to wait for
    _layAhead(job) {
      const key = jobKey(job);
      if (this._lays.has(key) || !this._layIsBig(job) || !this._offOn()) return null;
      if (this._layFlight.has(key)) return this._layFlight.get(key);
      const p = this._ha.soft(this._off.run('lay', job), 'layout', false).then((r) => {
        this._layFlight.delete(key);
        if (r) this._lays.set(key, r);
        // (it failed there: it is worked out here from now on, where its error shows as it always did)
        else if (r === false) this._offMode = 'never';
      });
      this._layFlight.set(key, p);
      return p;
    }
    // what _place is about to lay out, asked ahead: null when it needs no waiting for
    _layWarm() {
      if (!this._model || !this._offOn()) return null;
      const i = this._placeIn();
      return this._layAhead(this._layCall(i.lay, i.layE, i.V).job);
    }
    // ... for a model about to be shown (the open function's stays on the board meanwhile)
    _layWarmFor(model) {
      const was = this._model;
      this._model = model;
      try { return this._layWarm(); } finally { this._model = was; }
    }
    // place the boxes (then: _place and what follows it) now, or, when a big layout has to be worked out first, once
    // it is in; the board answers meanwhile. A promise while it waits (its button is busy), so nothing asked twice.
    _placeSoon(then) {
      const m = this._model, w = this._layWarm();
      if (!w) return then();
      this._layWait(true);
      return w.then(() => { this._layWait(false); if (this._model === m && this.isConnected) return then(); return undefined; });
    }
    _layWait(on) {
      this._layWaits = Math.max(0, (this._layWaits || 0) + (on ? 1 : -1));
      const el = this._$.loading, busy = this._layWaits > 0;
      if (busy) { el.textContent = T('laying_out'); el.hidden = false; }
      else if (el.textContent !== T('reading_configs')) { el.textContent = T('reading_configs'); el.hidden = true; }
    }
    // the trays as the boxes are now, and the arrows with each tray's members' arrows as one
    _bundleArrows(E) {
      // bundles from the arrows laid out (a box selected doesn't leave its tray for the lookups it shows)
      // (0.30.0) a folded section's pieces are one box: bundles are found among the rest, the section's box with them
      const m = this._model, vis = [...this._visibleKeys()], into = this._secInto(), secT = this._secTrays();
      const rest = into.size ? vis.filter((k) => !into.has(k)) : vis, base = this._lookupsOn() || this._cxOn() ? this._visEdges({ layout: true }) : E;
      // (bundles among the rest are found with the section's box standing for its pieces: thirty settings read by a
      // piece in it are still wired alike)
      const B = into.size ? this._bundlesOf(rest.concat(secT.map((t) => t.id)), this._secMerge(base, into)).filter((x) => !x.members.some((k) => k.startsWith('sec:'))) : this._bundlesOf(rest, base);
      const trays = (B.length ? trayRects(B, (k) => m.nodes.get(k), rest.map((k) => m.nodes.get(k)).concat(secT)) : []).concat(secT);
      this._trays = trays;
      this._trayOf = new Map(trays.flatMap((t) => t.members.map((k) => [k, t.id])));
      return trays.length ? bundledGraph(vis, E, trays).edges.filter((e) => e.from !== e.to) : E;
    }
    _trayTitle(t) {
      const n = t.members.length, l = t.links.length === 1 ? t.links[0] : null;
      if (!l) return P('bdl_n', n);
      const name = String(l.other).startsWith('sec:') ? this._secName(l.other) : this._nameOf(l.other), reads = l.role === 'condition' || l.role === 'source';
      if (l.dir === 'out') return l.role === 'trigger' ? P('bdl_start', n, { name }) : reads ? P('bdl_read_by', n, { name }) : l.role === 'call' ? P('bdl_run', n, { name }) : P('bdl_change', n, { name });
      return l.role === 'trigger' ? P('bdl_started_by', n, { name }) : reads ? P('bdl_reading', n, { name }) : l.role === 'call' ? P('bdl_run_by', n, { name }) : P('bdl_changed_by', n, { name });
    }
    _renderTrays() {
      const el = this._$.trays;
      if (!el) return;
      const L = this._model && this._layout(this._model.label), trays = (this._trays || []).filter((t) => !t.sec);
      // a tray kept as a frame (the frame holds just its boxes) is the frame: drawn without its own border
      const fm = L && L.frames.length ? [...frameMembers(L.frames, this._boxesNow()).values()].map((ks) => ks.slice().sort().join('|')) : [];
      el.innerHTML = trays.map((t) => {
        const id = esc(t.id), title = esc(this._trayTitle(t)), framed = fm.includes(t.members.slice().sort().join('|'));
        return `<div class="tray${framed ? ' framed' : ''}" data-bid="${id}" style="left:${+t.x}px;top:${+t.y}px;width:${+t.w}px;height:${+t.h}px">`
          + (framed ? '' : `<div class="bhead" data-bid="${id}" title="${T('bdl_head_t')}"><span class="btitle">${title}</span>`
          + (this._ver ? '' : `<button class="bkeep" data-act="bdl-frame" data-bid="${id}" title="${T('keep_as_frame_t')}" aria-label="${T('keep_as_frame')}: ${title}"><ha-icon icon="mdi:select-group"></ha-icon></button>`) + '</div>')
          + '</div>';
      }).join('');
    }
    // Keep as frame: a frame of the person's own where the tray is, its boxes kept where they are
    _bundleFrame(id) {
      const t = (this._trays || []).find((x) => x.id === id), m = this._model;
      if (!t || !m || this._ver) return;
      const label = m.label, L = this._layout(label), before = this._snap(label);
      this._freeze(L);
      const f = { id: uid(), title: this._trayTitle(t), x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) };
      L.frames.push(f);
      this._save(); this._renderFrames(); this._drawEdges();
      this._layoutStep(label, before, T('keep_as_frame'));
    }
    // (0.23.1) Arrange with frames: which frame each box is in is read first (its centre, the smaller frame when in
    // two); each frame's boxes are laid out inside it (the frame grows to hold them, never shrinks); the rest is laid
    // out together, clear of the frames and of boxes kept in place. Boxes not shown and kept boxes stay put.
    _arrangeFramed(L, keep) {
      // (0.30.0) a section holds its own list; a folded one is laid out as one box with the rest, its pieces moved with it
      const m = this._model, size = (k) => m.nodes.get(k) || this._secSize(k);
      const boxes = this._boxesNow(), shown = new Set(boxes.map((b) => b.k));
      const members = frameKeys(L.frames, boxes), framed = new Set([...members.values()].flat());
      const folded = this._secFoldedIds(), into = this._secInto(), open = L.frames.filter((f) => !folded.has(f.id));
      const nodes = {};
      Object.entries(L.nodes || {}).forEach(([k, p]) => { if (keep.has(k) || !shown.has(k) || into.has(k)) nodes[k] = p; });
      open.forEach((f) => {
        const ks = members.get(f.id).filter((k) => !keep.has(k));
        if (!ks.length) return;
        const r = fitInFrame(f, ks, this._layOut(ks), size);
        r.pos.forEach(([x, y], k) => { nodes[k] = { x, y }; });
        f.w = r.w; f.h = r.h;
      });
      const out = boxes.map((b) => b.k).filter((k) => !framed.has(k) && !keep.has(k)).concat(L.frames.filter((f) => folded.has(f.id)).map((f) => 'sec:' + f.id));
      if (out.length) {
        const auto = this._layOut(out, into), e = extent(out, auto, size);
        const ox = open.length ? Math.min(...open.map((f) => f.x)) : 0, oy = open.length ? Math.min(...open.map((f) => f.y)) : 0;
        const stay = boxes.filter((b) => keep.has(b.k) && !framed.has(b.k));
        const [dx, dy] = clearOf({ x: ox, y: oy, w: e.w, h: e.h }, open.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h })).concat(stay));
        out.forEach((k) => {
          const p = auto.get(k), x = Math.round(ox + p.x - e.x + dx), y = Math.round(oy + p.y - e.y + dy);
          if (!k.startsWith('sec:')) { nodes[k] = { x, y }; return; }
          // a folded section: its frame where its box goes, its pieces moved by as much
          const f = L.frames.find((g) => 'sec:' + g.id === k), mx = x - f.x, my = y - f.y;
          f.section.members.forEach((q) => { const o = nodes[q] || L.nodes[q]; if (o) nodes[q] = { x: o.x + mx, y: o.y + my }; });
          f.x = x; f.y = y;
        });
      }
      L.nodes = nodes;
    }
    // (0.23.1) Arrange inside one frame: only its boxes move, laid out inside it; the frame grows to hold them
    _arrangeFrame(id) {
      const m = this._model;
      if (!m || this._ver) return;
      const label = m.label, L = this._layout(label), f = L.frames.find((x) => x.id === id);
      if (!f) return;
      const keep = new Set(L.keep || []);
      const ks = (frameKeys(L.frames, this._boxesNow()).get(id) || []).filter((k) => !keep.has(k));
      if (!ks.length) { this._toast(T('frame_arrange_none')); return; }
      const before = this._snap(label);
      this._freeze(L);
      const r = fitInFrame(f, ks, this._layOut(ks), (k) => m.nodes.get(k));
      r.pos.forEach(([x, y], k) => { L.nodes[k] = { x, y }; });
      f.w = r.w; f.h = r.h;
      this._place(); this._render(); this._save();
      this._layoutStep(label, before, T('arrange_frame'));
    }
    // where the boxes shown are kept: the layout's, or a section open's own (0.30.0)
    _nodesOf(L) { return this._secViewStore(L) || L.nodes; }
    _arrange() {
      const label = this._model.label, before = this._snap(label);
      // a section open: its own places laid out again, nothing on the whole board moves
      // (0.37.0: a big function is laid out off the page first, _placeSoon; its button is busy meanwhile)
      if (this._secViewOn()) { this._secViewReset(); return this._placeSoon(() => { this._place(); this._freeze(this._layout(label)); this._render(); this._fit(); this._save(); this._layoutStep(label, before, T('arrange')); }); }
      this._arrangeData(label);
      return this._placeSoon(() => {
        this._place(); this._render(); this._fit(); this._save();
        this._layoutStep(label, before, T('arrange'));
      });
    }
    // Layout: frames and notes, auto-arrange and which way the function flows, what the arrows light up
    _layoutMenu(btn) {
      const arrows = { act: 'hl', icon: 'mdi:vector-polyline', text: T('arrows') + '…', title: T('arrows_what_lights_up_around') };
      if (this._ver) { this._menu(btn, [arrows], T('layout_menu')); return; }
      const V = this._vert(), chk = (on) => (on ? 'mdi:check' : 'mdi:blank');
      this._menu(btn, [
        { act: 'frame', icon: 'mdi:selection', text: T('frame'), title: T('draw_a_frame_to_group') },
        { act: 'note', icon: 'mdi:note-plus-outline', text: T('note'), title: T('add_a_note') },
        { sep: true },
        { act: 'arr-go', icon: 'mdi:auto-fix', text: T('auto_arrange_now'), title: T('auto_arrange_resets_positions_you') },
        { act: 'arr-dir', data: { dir: 'right' }, icon: chk(!V), text: T('flow_left_to_right'), title: T('flow_switch_t') },
        { act: 'arr-dir', data: { dir: 'down' }, icon: chk(V), text: T('flow_top_to_bottom'), title: T('flow_switch_t') },
        { sep: true },
        arrows,
        // what the board shows (0.24.0: moved here from the Key, which only explains the board's marks now)
        { sep: true },
        ...this._showItems(),
      ], T('layout_menu'));
    }
    _showItems() {
      const u0 = this._data.ui, u = this._model ? Object.assign({}, u0, this._flt(this._model.label)) : u0, nr = this._nrState();
      const items = [
        { act: 'show-tog', data: { tog: 'outside' }, checked: !!u.outside, text: T('show_outside_items') },
        { act: 'show-tog', data: { tog: 'suggest' }, checked: !!u.suggest, text: T('show_related_suggestions') },
        { act: 'show-tog', data: { tog: 'bundles' }, checked: !!u.bundles, text: T('show_bundles'), title: T('show_bundles_t') },
        { act: 'show-tog', data: { tog: 'lookups' }, checked: !!u.lookups, text: T('show_lookups'), title: T('show_lookups_t') },
        { act: 'show-tog', data: { tog: 'connectors' }, checked: !!u.connectors, text: T('show_connectors'), title: T('show_connectors_t') },
        { act: 'nr-tog', checked: u0.nodered === true, text: T('show_node_red_flows'), title: T('reads_your_node_red_app') },
      ];
      // Node-RED switched on but not read: why, and the way to let the board in
      if (u0.nodered === true && nr && nr.err) items.push(nr.need ? { act: 'nr-open', icon: 'mdi:login', text: T('open_node_red'), title: nr.err } : { icon: 'mdi:alert-circle-outline', text: nr.err, disabled: true });
      return items;
    }
    // what the board shows: outside items, related suggestions (for the function open, or the default)
    _setShow(key, on) {
      if (this._model) this._setFlt(this._model.label, key, on);
      else { this._data.ui[key] = on; this._save(); }
      if (key === 'suggest') this._open(this._data.ui.current, true);
      else if (this._model) this._placeSoon(() => { this._place(); this._render(); });
      // lookups on: the boxes stay where they are until Auto-arrange lays them out without those arrows
      if (key === 'lookups' || key === 'connectors') this._renderLegend();
      if (key === 'connectors' && on && this._model && this._longIds().size) this._toast(T('connectors_on'), [{ text: T('auto_arrange_now'), fn: () => this._arrange() }]);
      if (key === 'lookups' && on && this._model && this._model.edges.some((e) => e.lookup)) this._toast(T('lookups_on'), [{ text: T('auto_arrange_now'), fn: () => this._arrange() }]);
      this._refreshHl();
    }
    // Add: something new in this function, something already in Home Assistant, a template, a recipe
    _addMenu(btn) {
      this._menu(btn, [
        { act: 'new-automation', icon: 'mdi:robot-outline', text: T('automation'), title: T('new_automation_in_this_function') },
        { act: 'new-script', icon: 'mdi:script-text-outline', text: T('script'), title: T('new_script_in_this_function') },
        { act: 'new-helper', icon: 'mdi:tune-variant', text: T('helper') + '…', title: T('new_helper_in_this_function') },
        { act: 'tw-open', icon: 'mdi:code-braces-box', text: T('add_tpl_helper'), title: T('tw_menu_t') },
        { sep: true },
        { act: 'add-existing', icon: 'mdi:link-variant-plus', text: T('add_existing'), title: T('bring_automations_scripts_helpers_or') },
        { act: 'recipes', icon: 'mdi:chef-hat', text: T('add_recipe'), title: T('rcp_t') },
      ], T('add_menu_h'));
    }
    // a menu item that opens a menu of its own opens it from the button its first menu came from
    _menuAt(el, act) {
      if (!el.closest('.menu')) return el;
      return this._$.tools.querySelector(`[data-act="${act}"]`) || el;
    }
    // Organise only: what it means, and the way to Full manager (the integration's own options)
    _modeModal() {
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'concepts#the-two-modes', icon: 'mdi:shield-lock-outline', title: T('mode_organise'), lead: T('mode_explain'), body: `<p>${T('mode_how')}</p>`, foot: dialogFoot({ cancel: 'close', primary: { act: 'mode-go', text: T('mode_go') } }) });
      const b = m.querySelector('[data-act="mode-go"]');
      if (b) b.focus();
    }
    _goOptions() {
      history.pushState(null, '', '/config/integrations/integration/functions_board');
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    }
    // a new direction lays the whole function out again: boxes kept in place are let go too, since where they were
    // kept makes no sense turned a quarter turn. Undo puts the direction, the places and what was kept back
    _setDir(dir) {
      const label = this._model.label, L = this._layout(label), want = dir === 'down' ? 'down' : 'right';
      if ((L.dir || 'right') === want) return;
      const before = this._snap(label), kept = (L.keep || []).length;
      L.dir = want;
      L.keep = [];
      L.nodes = {};
      return this._placeSoon(() => {
        this._place(); this._render(); this._fit(); this._save();
        this._layoutStep(label, before, want === 'down' ? T('flow_top_to_bottom') : T('flow_left_to_right'));
        this._toast(kept ? P('flow_switched_kept', kept) : T('flow_switched'), [{ text: T('undo'), fn: () => this._undo() }]);
      });
    }

    // moving a box by hand keeps every other box where it is now too: the function is arranged by hand from then
    // on, until Auto-arrange
    _freeze(L) {
      const m = this._model;
      const N = this._nodesOf(L);
      this._visibleKeys().forEach((k) => { const n = m.nodes.get(k); if (n && !N[k] && !k.startsWith('tool:')) N[k] = { x: n.x, y: n.y }; });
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
    _onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // the list is no canvas: nothing in it pans, drags or draws an arrow
      if (e.target.closest('.outline')) return;
      // drawing an arrow (7.5): from the handle by dragging, or by clicking the other box
      if (e.target.closest('.lh') && this._sel) {
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this._listen(true);
        this._startLink(this._sel, true);
        if (this._linking) { this._linking.sx = e.clientX; this._linking.sy = e.clientY; }
        return;
      }
      // or from one of a box's points: from a right-hand one out of the box, from a left-hand one into it
      const port = this._full() && e.target.closest('.port');
      if (port) {
        const key = port.closest('.node').dataset.key;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this._listen(true);
        this._startLink(key, true, port.classList.contains('pl'));
        if (this._linking) { this._linking.sx = e.clientX; this._linking.sy = e.clientY; }
        return;
      }
      if (this._linking) {
        const node = e.target.closest('.node'), L = this._linking;
        this._endLink();
        if (node && node.dataset.key !== L.from) this._linkDialog(L.rev ? node.dataset.key : L.from, L.rev ? L.from : node.dataset.key);
        return;
      }
      // selected frame's resize handles and drag bar (0.23.0): above .nodes in .vp; handled before the button/bar skip
      const fh = e.target.closest('.fh');
      if (fh && this._model && !this._ver) {
        const L = this._layout(this._model.label), f = L.frames.find((x) => x.id === fh.dataset.fid);
        const fel = f && this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (f && fel) {
          this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          this._listen(true);
          this._drag = { type: 'resize', dir: fh.dataset.dir || 'se', sx: e.clientX, sy: e.clientY, moved: false, f, el: fel, ox: f.x, oy: f.y, ow: f.w, oh: f.h, before: this._snap(this._model.label) };
          return;
        }
      }
      const fbdrag = e.target.closest('.fbdrag');
      if (fbdrag && this._model && !this._ver) {
        const L = this._layout(this._model.label), f = L.frames.find((x) => x.id === fbdrag.dataset.fid);
        const fel = f && this._$.frames.querySelector(`.frame[data-fid="${f.id}"]`);
        if (f && fel) {
          this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          this._listen(true);
          const alone = (this._frameAlone && this._selFrame === f.id) || e.altKey;
          this._drag = { type: 'frame', sx: e.clientX, sy: e.clientY, moved: false, f, el: fel, ox: f.x, oy: f.y, alone, items: alone ? [] : this._inFrame(f), before: this._snap(this._model.label) };
          return;
        }
      }
      if (e.target.closest('button, select, input, textarea, .framebar, .edgebar, .zoom, .legend, .toast, .litbar, .flow .ghost, .flow .fnum')) return;
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._listen(true);
      if (this._pointers.size === 2) {
        this._dropHold(this._drag);
        const [p, q] = [...this._pointers.values()];
        this._drag = { type: 'pinch', d0: Math.hypot(p.x - q.x, p.y - q.y) || 1, v0: Object.assign({}, this._view), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
        return;
      }
      if (this._pointers.size > 2) return;
      const base = { sx: e.clientX, sy: e.clientY, moved: false }, m = this._model, L = m && this._layout(m.label);
      const nodeEl = e.target.closest('.node'), fhead = e.target.closest('.fhead'), nhead = e.target.closest('.nhead');
      // (0.28.0) a tray's heading moves its boxes together
      const bhead = e.target.closest('.bhead');
      if (bhead && m && !this._ver) {
        const t = (this._trays || []).find((x) => x.id === bhead.dataset.bid);
        if (t) {
          const items = t.members.map((k) => ({ n: m.nodes.get(k), el: this._els.get(k) })).filter((it) => it.n).map((it) => Object.assign(it, { ox: it.n.x, oy: it.n.y }));
          this._grab(e, Object.assign(base, { type: 'tray', t, el: bhead.parentElement, items, before: this._snap(m.label) }));
          return;
        }
      }
      if (nodeEl && m) {
        const n = m.nodes.get(nodeEl.dataset.key);
        if (n) { this._grab(e, Object.assign(base, { type: 'node', n, el: nodeEl, ox: n.x, oy: n.y, before: this._snap(m.label) })); return; }
      }
      if (fhead && L && !this._ver) {
        const f = L.frames.find((x) => x.id === fhead.dataset.fid);
        if (f) {
          const alone = (this._frameAlone && this._selFrame === f.id) || e.altKey;
          this._grab(e, Object.assign(base, { type: 'frame', f, el: fhead.parentElement, ox: f.x, oy: f.y, alone, items: alone ? [] : this._inFrame(f), before: this._snap(m.label) }));
          return;
        }
      }
      if (nhead && L) {
        const nt = L.notes.find((x) => x.id === nhead.dataset.nid);
        if (nt) { this._grab(e, Object.assign(base, { type: 'note', nt, el: nhead.parentElement, ox: nt.x, oy: nt.y, before: this._snap(m.label) })); return; }
      }
      const borderFrame = L && !this._ver ? this._frameBorderAt(e) : null;
      this._drag = Object.assign(base, { type: 'pan', ox: this._view.x, oy: this._view.y, borderFrame: borderFrame ? borderFrame.id : null });
    }
    // On a touch screen a box, frame or note moves only after it has been held still for half a second (a phone's
    // long-press). A finger that moves sooner pans the board, so swiping across boxes to look around doesn't drag them.
    _grab(e, d) {
      this._drag = d;
      if (e.pointerType !== 'touch') return;
      d.touch = true; d.wait = true;
      this._clock.after('hold', HOLD_MS, () => this._lift(d));
    }
    // picked up: it shows, and the phone buzzes the way Home Assistant's own buttons make it (0.13.0): its 'haptic'
    // event, which the companion app turns into the phone's buzz, and a browser into a vibration if the person's
    // profile allows it (navigator.vibrate alone does nothing in the app)
    _lift(d) {
      if (!d || this._drag !== d || !d.wait) return;
      this._clock.cancel('hold');
      d.wait = false;
      if (d.el) d.el.classList.add('lifted');
      window.dispatchEvent(new CustomEvent('haptic', { detail: 'medium', bubbles: true, composed: true }));
    }
    _dropHold(d) {
      if (!d) return;
      this._clock.cancel('hold'); d.wait = false;
      if (d.el) d.el.classList.remove('lifted');
    }
    _inFrame(f) {
      const items = [], r = this._secRect(f), inside = (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      // a section moves the pieces it lists (folded ones too); a frame what's inside it that no section lists
      const sec = isSection(f) ? new Set(f.section.members) : null, listed = new Set(this._secFrames().flatMap((g) => g.section.members));
      this._els.forEach((el, k) => {
        const n = this._model.nodes.get(k);
        if (n && (sec ? sec.has(k) : !listed.has(k) && inside(n.x + n.w / 2, n.y + n.h / 2))) items.push({ n, el, ox: n.x, oy: n.y });
      });
      this._layout(this._model.label).notes.forEach((nt) => {
        if (inside(nt.x + 20, nt.y + 10)) items.push({ nt, el: this._$.notes.querySelector(`.note[data-nid="${nt.id}"]`), ox: nt.x, oy: nt.y });
      });
      return items;
    }
    _onMove(e) {
      if (this._pointers.has(e.pointerId)) this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._linking && this._linking.drag) { this._linkMove(e); return; }
      let d = this._drag;
      if (!d) return;
      if (d.type === 'pinch') {
        if (this._pointers.size < 2) return;
        const [p, q] = [...this._pointers.values()];
        this._view = Object.assign({}, d.v0);
        this._zoomAt(d.mx, d.my, Math.hypot(p.x - q.x, p.y - q.y) / d.d0);
        return;
      }
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (d.wait) {
        // a finger can wobble a little while it holds; past that, before the second is up, it's a pan
        if (Math.hypot(dx, dy) < 10) return;
        this._dropHold(d);
        d = this._drag = { type: 'pan', touch: true, sx: d.sx, sy: d.sy, moved: false, ox: this._view.x, oy: this._view.y };
      }
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      const k = this._view.k, mv = (o, x, y) => { o.x = Math.round(x); o.y = Math.round(y); };
      if (d.type === 'pan') { this._view.x = d.ox + dx; this._view.y = d.oy + dy; this._applyView(); return; }
      if (d.type === 'resize') {
        this._applyFrameResize(d.f, d.dir || 'se', d.ox, d.oy, d.ow, d.oh, dx / k, dy / k);
        d.el.style.left = d.f.x + 'px'; d.el.style.top = d.f.y + 'px';
        d.el.style.width = d.f.w + 'px'; d.el.style.height = d.f.h + 'px';
        this._positionFrame();
        return;
      }
      if (d.type === 'note') { mv(d.nt, d.ox + dx / k, d.oy + dy / k); d.el.style.left = d.nt.x + 'px'; d.el.style.top = d.nt.y + 'px'; return; }
      if (d.type === 'node') { mv(d.n, d.ox + dx / k, d.oy + dy / k); d.el.style.left = d.n.x + 'px'; d.el.style.top = d.n.y + 'px'; }
      if (d.type === 'tray') d.items.forEach((it) => { mv(it.n, it.ox + dx / k, it.oy + dy / k); if (it.el) { it.el.style.left = it.n.x + 'px'; it.el.style.top = it.n.y + 'px'; } });
      if (d.type === 'frame') {
        mv(d.f, d.ox + dx / k, d.oy + dy / k);
        d.el.style.left = d.f.x + 'px'; d.el.style.top = d.f.y + 'px';
        d.items.forEach((it) => {
          const o = it.n || it.nt;
          mv(o, it.ox + dx / k, it.oy + dy / k);
          if (it.el) { it.el.style.left = o.x + 'px'; it.el.style.top = o.y + 'px'; }
        });
        this._positionFrame();
        if (!d.items.length) return;
      }
      this._clock.frame('edges', () => { this._drawEdges(); this._positionNodebar(); });
    }
    _onUp(e) {
      this._pointers.delete(e.pointerId);
      if (!this._pointers.size) this._listen(false);
      if (this._linking && this._linking.drag) {
        const L = this._linking, hit = this.shadowRoot.elementFromPoint(e.clientX, e.clientY), node = hit && hit.closest && hit.closest('.node');
        const moved = Math.hypot(e.clientX - (L.sx || e.clientX), e.clientY - (L.sy || e.clientY)) > 6;
        if (node && node.dataset.key !== L.from) { this._endLink(); this._linkDialog(L.rev ? node.dataset.key : L.from, L.rev ? L.from : node.dataset.key); }
        else if (moved) this._endLink();
        else L.drag = false;  // a click on the handle: now click the other box
        return;
      }
      const d = this._drag;
      if (!d) return;
      if (d.type === 'pinch') { if (this._pointers.size < 2) { this._drag = null; this._saveView(); } return; }
      this._drag = null;
      this._dropHold(d);
      const label = this._model && this._model.label, L = label && this._layout(label);
      if (d.type === 'node') {
        if (!d.moved) { this._select(d.n.key); this._inspFollow(true); }
        else { this._freeze(L); this._nodesOf(L)[d.n.key] = { x: d.n.x, y: d.n.y }; this._save(); this._drawEdges(); this._layoutStep(label, d.before, T('move', { name: d.n.name })); this._secAsk(d.n); }
      } else if (d.type === 'tray') {
        if (d.moved) { this._freeze(L); const N = this._nodesOf(L); d.items.forEach((it) => { N[it.n.key] = { x: it.n.x, y: it.n.y }; }); this._save(); this._drawEdges(); this._layoutStep(label, d.before, P('move_n_boxes', d.items.length)); }
      } else if (d.type === 'pan') {
        if (!d.moved) { if (d.borderFrame) this._selectFrame(d.borderFrame); else { this._select(null); this._clickAway(); this._inspFollow(true); } } else { this._fitNext = null; this._saveView(); }
      } else if (d.type === 'frame') {
        if (d.moved) this._frameDragAt = Date.now();
        if (!d.moved) {
          this._selectFrame(d.f.id);
        } else {
          if (d.items.length) {
            this._freeze(L);
            d.items.forEach((it) => { if (it.n) L.nodes[it.n.key] = { x: it.n.x, y: it.n.y }; });
          }
          this._save();
          if (d.items.length) this._drawEdges();
          this._positionFrame();
          this._layoutStep(label, d.before, T('move_frame'));
          if (this._selFrame !== d.f.id) this._selectFrame(d.f.id);
        }
      } else if ((d.type === 'resize' || d.type === 'note') && d.moved) { this._save(); if (d.type === 'resize') this._positionFrame(); this._layoutStep(label, d.before, d.type === 'resize' ? T('resize_frame') : T('move_note')); }
    }
    _onWheel(e) {
      if (e.target.closest('.outline')) return;
      e.preventDefault();
      this._zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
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
      if (a && this._ver && !VER_OK_ACTS.test(a)) { this._toast(T('ver_readonly')); return; }
      const h = a && this._acts().get(a);
      const inMenu = !!(this._menuEl && this._menuEl.contains(el));
      // a button whose action is still being carried out takes no second click (0.22.1)
      if (el.getAttribute('aria-busy') === 'true') return;
      const r = h ? h(el, { a, label, need, ev }) : null;
      if (r && typeof r.then === 'function') this._busy(el, r, a);
      // a menu item done is a menu closed (the problems' ⋯ items are the row's own actions, which don't close it)
      if (inMenu && this._menuEl && this._menuEl.contains(el)) this._closeMenu();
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
          'pause': (el) => { this._pause(el); },
          'off-list': (el) => { this._offList(el); },
          'off-pick': (el) => { this._closeMenu(); this._cxGo(el.dataset.k); },
          'on-all': () => this._onDo('all'),
          'on-ref': () => this._onDo('ref'),
          'on-back': () => this._onDo('back'),
          'on-pause': () => this._onDo('pause'),
          'on-save': () => { this._onDo('save'); },
          'zoomin': () => { this._zoomCenter(1.2); },
          'zoomout': () => { this._zoomCenter(1 / 1.2); },
          'fit': () => { this._fitPress(); },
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
              window.open(this._dw.state.url, '_blank');
            }
          },
          'back': () => { this._openDebug({ keep: true }); },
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
    _onKey(e) {
      const t = e.composedPath()[0];
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
      if (typing) {
        e.stopPropagation();  // keep Home Assistant's single-key shortcuts out of the board's own fields
        if ((e.key === 'Enter' || e.key === 'Escape') && t.classList && t.classList.contains('ftin')) { if (e.key === 'Escape') t._cancel = true; t.blur(); }
        if (e.key === 'Enter' && t.classList && t.classList.contains('search')) e.preventDefault();
        if (t.classList && t.classList.contains('tprename')) { if (e.key === 'Enter') { e.preventDefault(); this._tunePresetOk(); } else if (e.key === 'Escape') this._tunePresetCancel(); }
        if (e.key === 'Enter' && t.classList && t.classList.contains('sbval') && this._sbxOn()) { e.preventDefault(); this._sbxAction('sbx-set', t); }
        if (t.classList && t.classList.contains('find')) {
          if (e.key === 'Enter') { const b = this._$.list.querySelector('.fgo'); if (b) b.click(); }
          if (e.key === 'Escape') this._findClear();
        }
        return;
      }
      // a segmented control or tabs (lib/kit.js): the arrow keys move to the next choice and pick it
      if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && t && t.parentElement && t.parentElement.matches('.fbseg,.fbtabs')) {
        const all = [...t.parentElement.querySelectorAll(':scope > button:not([disabled])')], k = all.indexOf(t);
        const nx = all[(k + (/Left|Up/.test(e.key) ? all.length - 1 : 1)) % all.length];
        if (nx && nx !== t) {
          e.preventDefault(); e.stopPropagation(); nx.focus(); nx.click();
          // a view drawn again whole has a new button for that choice: focus goes to it
          if (!nx.isConnected) { const again = this.shadowRoot.querySelector(`[data-act="${CSS.escape(nx.dataset.act || '')}"][data-v="${CSS.escape(nx.dataset.v || '')}"]`); if (again) again.focus(); }
        }
        return;
      }
      // a folded section's box (0.30.0): Enter or Space selects it, its bar's first button gets the focus
      if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('secbox')) {
        e.preventDefault(); e.stopPropagation();
        this._selectFrame(t.dataset.fid);
        const b = this._$.framebar.querySelector('button');
        if (b) b.focus();
        return;
      }
      e._fbDone = true;
      if (this._model && (this._olKeyOn(e, t) || this._boxKey(e, t))) return;
      this._hotkey(e);
    }
    // keys pressed while focus is outside the board (after a click on the canvas, focus is on the page)
    _winKey(e) {
      if (e._fbDone || e.defaultPrevented || !this.isConnected || !this._data || !this._$.board.clientWidth) return;
      const t = e.composedPath()[0];
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      if (e.composedPath().some((x) => x.tagName && /^(HA-DIALOG|HA-MORE-INFO-DIALOG|DIALOG)$/.test(x.tagName))) return;
      this._hotkey(e);
    }
    _hotkey(e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zZy]$/.test(e.key)) {
        if (!this._$.modal.hidden) return;
        e.preventDefault();
        if (e.key === 'y' || e.shiftKey) this._redo(); else this._undo();
        return;
      }
      if (/^[0-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && this._sel && this._$.modal.hidden) {
        // number keys set how many arrows away the highlight reaches; 0 is all (7.1)
        const hl = this._data.ui.hl || {};
        this._setHl({ depth: +e.key, mode: ['chain', 'off'].includes(hl.mode || 'chain') ? 'both' : hl.mode });
        return;
      }
      if (this._frameKey(e)) return;
      if (e.key === 'Escape') {
        if (this._menuEl) this._closeMenu();
        else if (!this._$.modal.hidden) this._closeModal();
        else if (this._linking) { this._endLink(); this._$.toast.hidden = true; }
        else if (this._selEdge) this._clearEdgeSel();
        else if (this._lit) this._clearLit();
        // a box's panel is the selection's: Escape lets the box go, and its panel with it
        else if (this._sel && this._inspOn()) { this._select(null); this._inspShow(); }
        else if (this._dw.state) this._closeDrawer();
        else if (this._selFrame) this._selectFrame(null);
        else { this._select(null); this._inspFollow(true); }
      }
    }

    /* ---------- node actions ---------- */
    _itemId(n) {
      const r = this._entMap.get(n.key);
      if (r && r.unique_id) return r.unique_id;
      // (0.25.0) an automation the registry hasn't been read for yet says its id in its state
      const st = n.domain === 'automation' && this._hass.states[n.key];
      if (st && st.attributes && st.attributes.id) return String(st.attributes.id);
      return n.domain === 'script' ? n.key.slice(7) : null;
    }
    // Whether a selected box has a Jinja template that Template Studio can explain (template helpers, or cached automations/scripts with Jinja)
    _canExplainTemplate(n) {
      if (!n || n.key.includes(':')) return false;
      const reg = this._entMap.get(n.key);
      if (reg && reg.platform === 'template') return true;
      const src = this._src && this._src.get(n.key);
      if (src && (src.how === 'template' || src.how === 'triggers' || (src.rule && src.rule.kind === 'template'))) return true;
      if (n.domain === 'automation' || n.domain === 'script') {
        const cfg = this._store.get('cfg:' + n.key);
        if (cfg && TPL_RE.test(JSON.stringify(cfg))) return true;
      }
      return false;
    }
    // ha: Home Assistant's own editor, also for an item a recipe made (which otherwise opens in its recipe)
    _openItem(n, ha) {
      if (n.kind === 'nodered') { this._openNodeRed(n.nr.sub, T('node_red_2', { tabLabel: n.nr.tabLabel })); return; }
      if (!ha && this._bldHas(n.key)) { this._bldEdit(n); return; }
      if (n.domain === 'automation' || n.domain === 'script') {
        const id = this._itemId(n);
        if (id) { this._openDrawer(`/config/${n.domain}/edit/${encodeURIComponent(id)}`, n.name); return; }
        this._moreInfo(n.key); return;
      }
      if (n.domain === 'device') { this._openDrawer(`/config/devices/device/${n.key.slice(7)}`, n.name); return; }
      if (!n.key.includes(':')) this._moreInfo(n.key);
    }
    _openTraces(n) {
      const id = this._itemId(n);
      if (id) this._openDrawer(`/config/${n.domain}/trace/${encodeURIComponent(id)}`, T('traces', { name: n.name }));
    }
    _moreInfo(entityId, view) {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: view ? { entityId, view } : { entityId }, bubbles: true, composed: true }));
    }
    // what Edit opens on a box that isn't an automation or script: a helper's settings (where its options are,
    // also a template helper's template), a scene in Home Assistant's scene editor. Set up in YAML without an ID,
    // neither can be changed from the UI.
    _editOf(n) {
      if (n.key.includes(':')) return null;
      const st = this._hass.states[n.key];
      if (n.domain === 'scene') {
        const id = st && st.attributes.id;
        return id ? { url: `/config/scene/edit/${encodeURIComponent(id)}` } : { off: T('set_up_in_yaml_without_a') };
      }
      if (this._scopeOf(n.key) !== 'helpers') return null;
      return this._entMap.has(n.key) ? { view: 'settings' } : { off: T('set_up_in_yaml_without_a') };
    }
    _editItem(n) {
      if (this._bldHas(n.key)) { this._bldEdit(n); return; }
      const ed = this._editOf(n);
      if (!ed || ed.off) return;
      if (ed.url) this._openDrawer(ed.url, n.name);
      else this._moreInfo(n.key, ed.view);
    }
    // double-click and Enter: edit what can be edited, otherwise open it
    _editOrOpen(n) {
      // (0.37.0) an automation or a script opens in the board's own Edit (one a builder made, in its builder);
      // Home Assistant's editor is the panel's Open in Home Assistant
      // (b10: a helper with settings to edit here, too)
      if (n.kind !== 'nodered' && n.kind !== 'tool' && !this._bldHas(n.key) && this._canTune(n)) { if (this._sel !== n.key) this._select(n.key); this._openTune(n); return; }
      const ed = n.domain === 'automation' || n.domain === 'script' ? null : this._editOf(n);
      if (ed && !ed.off) this._editItem(n); else this._openItem(n);
    }
    async _nodeAction(a, el) {
      const m = this._model, n = m && m.nodes.get(this._sel);
      if (!n) return;
      const label = this._data.ui.current;
      if (a === 'open') { this._openItem(n); return; }
      if (a === 'edit') { this._editItem(n); return; }
      if (a === 'trace') { this._openTraces(n); return; }
      if (a === 'delete') { this._deleteItemDialog(n.key); return; }
      if (a === 'toggle') {
        const st = this._hass.states[n.key];
        // (0.22.2: a refusal, no snapshot or the mode, was lost unsaid)
        // (0.37.1b5) recorded, with an Undo step, as the board's other ways to turn an automation on or off are
        if (st) {
          const rec = this._rec(), on = st.state !== 'on';
          let err = null;
          try { await rec.service('automation', on ? 'turn_on' : 'turn_off', {}, { entity_id: n.key }); } catch (e) { err = e; }
          const kept = this._keep(rec, { label, text: on ? T('toggle_step_on', { name: n.name }) : T('toggle_step_off', { name: n.name }) });
          if (err) this._toast(T('toggle_err', { name: n.name, e: errText(err) }), kept ? [{ text: T('undo'), fn: () => this._undo() }] : undefined);
        }
        return;
      }
      if (a === 'remove') {
        this._twoStep(el, T('remove_from_function'), async () => {
          const rec = this._rec(), text = T('remove_from_2', { name: n.name, fnName: this._fnName(label) });
          try {
            await this._label(n.key, label, false, false, rec);
            this._keep(rec, { label, text });
            this._toast(T('removed_from_it_still_exists', { name: n.name, fnName: this._fnName(label) }), [{ text: T('undo'), fn: () => this._undo() }]);
            this._select(null);
          } catch (e) { this._keep(rec, { label, text }); this._toast(T('could_not_remove', { message: errText(e) })); }
        });
        return;
      }
      if (a === 'add') {
        const rec = this._rec(), text = T('add_to_5', { name: n.name, fnName: this._fnName(label) });
        try {
          await this._label(n.key, label, true, true, rec);
          this._keep(rec, { label, text });
          this._toast(T('added_to_3', { name: n.name, fnName: this._fnName(label) }), [{ text: T('undo'), fn: () => this._undo() }]);
        } catch (e) { this._keep(rec, { label, text }); this._toast(T('could_not_add_3', { name: n.name, noLabelWhy: this._noLabelWhy(n.key, e) })); }
      }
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
      this._dw.open('frame', { url, title, edKey: ed ? ed.key : null, back: !!opt.back });
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead">${opt.back ? `${btn({ kind: 'icon', act: 'back', icon: 'mdi:arrow-left', label: T('back_to_runs') })}` : ''}<span class="dtitle">${esc(title)}</span>${opt.capture && this._capture ? `<span class="dcap" title="${T('anything_you_create_here_gets', { fnName: esc(this._fnName(this._capture.label)) })}">${T('saves_into', { fnName: esc(this._fnName(this._capture.label)) })}</span>` : ''}${btn({ kind: 'icon', act: 'newtab', icon: 'mdi:open-in-new', label: T('open_in_a_new_tab') })}${helpBtn('building#editing-in-home-assistants-editor', T('help_editor'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><iframe title="${esc(title)}" src="${esc(url)}"></iframe>`);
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
    // A Tune panel's unsaved changes are kept (and said so)
    _clickAway() {
      const st = this._dw.state;
      if (!st || ['frame', 'sandbox', 'debug'].includes(st.mode) || this._linking) return;
      if (st.mode === 'tune' && this._tuneHolds()) return;
      this._closeDrawer();
    }
    // Undo for edits made in Home Assistant's own editor (0.23.0; the watch itself is lib/drawer.js's EditorWatch since
    // 0.24.0): an automation, script or scene opened in the editor from the board (or in a new tab, or the phone app)
    _readStoredConfig(dom, id) {
      return this._api('GET', `config/${dom}/config/${encodeURIComponent(id)}`, undefined, { optional: 'one set up in YAML has no stored config to read', fallback: null });
    }
    _watchEditor(url, title, external = false) {
      if (this._ver || !this._model) return null;
      const m = /^\/config\/(automation|script|scene)\/edit\/([^/?#]+)/.exec(String(url || ''));
      if (!m) return null;
      return this._ew.watch(m[1], decodeURIComponent(m[2]), { name: title, label: (this._data && this._data.ui.current) || this._model.label, external });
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
    _onRun(ev) {
      const k = ev && ev.data && ev.data.entity_id, m = this._model;
      if (!m || !k || !m.nodes.has(k)) return;
      this._pulse(k);
      this._clock.after('runs', 2500, async () => {
        await this._loadRuns();
      });
    }
    // states worth offering for a simulated change: what the function's triggers wait for first
    _stateHints(n) {
      const st = this._hass.states[n.key], A = (st && st.attributes) || {}, out = new Set();
      (this._model ? this._model.edges : []).forEach((e) => { if (e.from === n.key) e.tfs.forEach((f) => (f.to || []).forEach((s) => out.add(s))); });
      const by = { binary_sensor: ['on', 'off'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked', 'jammed'], valve: ['open', 'closed'],
        light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], siren: ['on', 'off'], schedule: ['on', 'off'], person: ['home', 'not_home'],
        device_tracker: ['home', 'not_home'], media_player: ['playing', 'paused', 'idle', 'off'], vacuum: ['cleaning', 'docked', 'returning', 'idle'],
        alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'armed_night', 'triggered'] };
      (by[n.domain] || []).forEach((s) => out.add(s));
      if (n.domain === 'climate') toList(A.hvac_modes).forEach((s) => out.add(s));
      if (n.domain === 'select' || n.domain === 'input_select') toList(A.options).forEach((s) => out.add(s));
      if (n.domain === 'input_boolean') ['on', 'off'].forEach((s) => out.add(s));
      if (n.domain === 'timer') ['idle', 'active', 'paused'].forEach((s) => out.add(s));
      if (n.domain === 'sun') ['above_horizon', 'below_horizon'].forEach((s) => out.add(s));
      if (n.domain === 'input_number' || n.domain === 'number') [A.min, A.max].forEach((s) => { if (s != null) out.add(String(s)); });
      if (st) out.add(st.state);
      return [...out].filter((s) => s != null && s !== '').map(String).slice(0, 30);
    }
    // what a test starts from: the data the function's own triggers and actions use
    _prefill(n, what) {
      const m = this._model, k = n.key;
      if (what === 'event' || what === 'mqtt') {
        for (const e of (m ? m.edges : [])) {
          if (e.from !== k || !e.trigs) continue;
          for (const t of e.trigs) {
            const node = t.t || {};
            if (what === 'event' && node.event_data && typeof node.event_data === 'object') return JSON.parse(JSON.stringify(node.event_data));
            if (what === 'mqtt' && node.payload != null) return String(node.payload);
          }
        }
        return what === 'mqtt' ? '' : {};
      }
      for (const e of (m ? m.edges : [])) {
        if (e.to !== k || !e.acts) continue;
        const a = e.acts.find((x) => x && x.data && typeof x.data === 'object');
        if (a) { const d = JSON.parse(JSON.stringify(a.data)); delete d.entity_id; return d; }
      }
      return { message: T('test_from_the_functions_board') };
    }
    // a notification button: the event a phone fires when it is pressed, as the function's own trigger waits for it
    _buttonEvent(n) {
      const id = n.key.slice(5);
      for (const e of (this._model ? this._model.edges : [])) {
        if (e.from !== n.key || !e.trigs) continue;
        for (const t of e.trigs) { const et = t.t && t.t.event_type; if (typeof et === 'string' && NOTIFY_EVENTS[et]) return { event_type: et, event_data: { [NOTIFY_EVENTS[et]]: id } }; }
      }
      return { event_type: 'mobile_app_notification_action', event_data: { action: id } };
    }
    async _scriptFields(k) {
      const cfg = await this._fetchConfig(k);
      const f = cfg && cfg.fields && typeof cfg.fields === 'object' ? cfg.fields : {};
      return Object.entries(f).map(([name, x]) => ({ name, type: 'selector', label: (x && x.name) || name, selector: (x && x.selector) || { text: {} },
        value: x && x.default !== undefined ? x.default : undefined, required: !!(x && x.required),
        hint: (x && (x.description || (x.example != null ? T('for_example', { stringify: typeof x.example === 'object' ? JSON.stringify(x.example) : x.example }) : ''))) || '' }));
    }
    // a kept test back into the fields it was made with
    _valsOf(spec, t) {
      if (t.kind === 'action') return Object.assign({}, t.data || {});
      if (t.kind === 'state') return { state: t.state };
      if (t.kind === 'event') return { event_data: t.event_data || {} };
      if (t.kind === 'mqtt') return { payload: t.payload };
      if (t.kind === 'notify') return { data: t.data || {} };
      if (t.kind === 'run') return t.target.startsWith('automation.') ? { check: !t.skip_condition } : Object.assign({}, t.variables || {});
      return {};
    }
    _fieldHTML(f, i, vals) {
      const v = vals && f.name in vals ? vals[f.name] : f.value, id = 'tf' + i;
      const lab = (inner) => `<label>${esc(f.label)}${inner}${f.hint ? `<span class="fh">${esc(f.hint)}</span>` : ''}</label>`;
      if (f.type === 'bool') return `<label class="chk"><input type="checkbox" name="${id}" ${v ? 'checked' : ''}>${esc(f.label)}</label>`;
      if (f.type === 'select') return lab(`<select name="${id}">${toList(f.options).map((o) => `<option ${String(o) === String(v) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`);
      if (f.type === 'number') {
        const at = (k, x) => (x != null && x !== '' ? ` ${k}="${esc(x)}"` : '');
        return lab(`<input type="number" name="${id}" value="${esc(v == null ? '' : v)}"${at('min', f.min)}${at('max', f.max)}${f.step != null ? at('step', f.step) : ' step="any"'}>`);
      }
      if (f.type === 'date' || f.type === 'time') return lab(`<input type="${f.type}" name="${id}" value="${esc(v || '')}"${f.type === 'time' ? ' step="1"' : ''}>`);
      if (f.type === 'object') return `<div class="selbox" data-f="${i}">${lab(`<textarea name="${id}" rows="4" spellcheck="false">${esc(toLoose(v))}</textarea>`)}</div>`;
      if (f.type === 'selector') return `<div class="selbox" data-f="${i}">${lab(`<input name="${id}" value="${esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v)}">`)}</div>`;
      const opts = f.options && f.options.length ? `<datalist id="dl${i}">${f.options.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>` : '';
      return lab(`<input name="${id}" value="${esc(v == null ? '' : v)}"${opts ? ` list="dl${i}"` : ''}>${opts}`);
    }
    // a test in a few words, for its button, its toast and the logbook
    _describeTest(t) {
      const who = this._boxName(t.target);
      switch (t.kind) {
        case 'action': {
          const s = t.service.split('.')[1], v = t.data || {};
          const verb = { turn_on: T('turn_on'), turn_off: T('turn_off'), toggle: T('toggle'), press: T('press_2'), increment: T('increment'), decrement: T('decrement'), reset: T('reset'),
            set_value: T('set'), select_option: T('set'), set_datetime: T('set'), start: T('start'), finish: T('finish'), cancel: T('cancel'), pause: T('pause') }[s] || t.service;
          const val = v.value != null ? ' to ' + v.value : v.option != null ? ' to ' + v.option : v.duration ? ' for ' + v.duration : (v.date || v.time) ? ' to ' + [v.date, v.time].filter(Boolean).join(' ') : '';
          return verb + ' ' + who + val;
        }
        case 'state': return T('simulated', { who, state: t.state });
        case 'event': return t.target.startsWith('nact:') ? T('press', { who }) : T('fire', { event_type: t.event_type });
        case 'mqtt': return T('publish_to', { topic: t.topic });
        case 'notify': return T('send_a_test_notification_with', { who });
        case 'run': return T('run', { who, extra: t.skip_condition ? T('without_its_conditions') : '' });
        default: return T('test_2');
      }
    }
    _boxName(k) {
      const n = this._model && this._model.nodes.get(k);
      return n ? n.name : String(k).includes(':') ? String(k).slice(String(k).indexOf(':') + 1) : this._nameOf(k);
    }
    // a notification's templates, filled in by Home Assistant, as sending it from an automation would
    async _fillTemplates(v) {
      if (typeof v === 'string') { if (!TPL_RE.test(v)) return v; const r = await this._renderOnce(v); return r == null ? v : typeof r === 'string' ? r : JSON.stringify(r); }
      if (Array.isArray(v)) return Promise.all(v.map((x) => this._fillTemplates(x)));
      if (v && typeof v === 'object') { const out = {}; for (const [k, x] of Object.entries(v)) out[k] = await this._fillTemplates(x); return out; }
      return v;
    }
    _renderOnce(template) {
      return new Promise((resolve) => {
        let done = false, unsub = null;
        const fin = (v) => { if (done) return; done = true; this._clock.cancel(to); resolve(v); this._ha.drop(unsub); };
        unsub = this._haConn.subscribeMessage((msg) => fin(msg && !msg.error ? msg.result : null), { type: 'render_template', template, strict: false, report_errors: true, timeout: 3 }, { fallback: null }).then((u) => { if (!u) fin(null); return u; });
        const to = this._clock.deadline(4000, () => fin(null));
      });
    }
    // the open function's tool boxes, again from its layout (after adding, removing or undoing one)
    _syncTools() {
      const m = this._model;
      if (!m) return;
      [...m.nodes.keys()].filter((k) => k.startsWith('tool:')).forEach((k) => m.nodes.delete(k));
      m.edges = m.edges.filter((e) => e.role !== 'tool');
      this._toolNodes(m.label, m.nodes, m.edges);
    }
    _freeSpot(x, y, w, h) {
      const boxes = this._model ? [...this._model.nodes.values()] : [];
      const hit = (px, py) => boxes.some((o) => px < o.x + o.w + 16 && px + w + 16 > o.x && py < o.y + o.h + 12 && py + h + 12 > o.y);
      let px = Math.round(x), py = Math.round(y);
      for (let i = 0; i < 40 && hit(px, py); i++) py += h + 12;
      return { x: px, y: py };
    }
    _addTool(tool, near, w, h, text) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label), c = this._center();
      L.tools = (L.tools || []).concat([tool]);
      const n = near && this._model.nodes.get(near);
      L.nodes['tool:' + tool.id] = tool.type === 'inject'
        ? this._freeSpot(n ? n.x - w - 70 : c.x - w / 2, n ? n.y : c.y, w, h)
        : this._freeSpot(n ? n.x : c.x - w / 2, n ? n.y + n.h + 30 : c.y - h / 2, w, h);
      this._save(); this._syncTools(); this._place(); this._render(); this._startMonitors();
      this._layoutStep(label, before, text);
      this._showBox('tool:' + tool.id);
    }
    // a box placed out of sight, or under the key, is brought into view
    _showBox(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      const v = this._view, W = this._openWidth(), H = this._openHeight();
      const x = n.x * v.k + v.x, y = n.y * v.k + v.y, w = n.w * v.k, h = n.h * v.k;
      const vr = this._$.vp.getBoundingClientRect(), lr = this._$.legend.getBoundingClientRect();
      const lx = lr.left - vr.left, ly = lr.top - vr.top, under = lr.width && x < lx + lr.width && x + w > lx && y < ly + lr.height && y + h > ly;
      if (x < 8 || y < 8 || x + w > W - 8 || y + h > H - 8 || under) { this._centerOn(key); this._saveView(); }
    }
    _keepTest(test) { this._addTool({ id: uid(), type: 'inject', title: this._describeTest(test), test }, test.target, XW, 48, T('keep_a_test_on_the')); }
    _saveTool(id, test) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      L.tools = (L.tools || []).map((t) => (t.id === id ? Object.assign({}, t, { test, title: this._describeTest(test) }) : t));
      this._save(); this._syncTools(); this._place(); this._render();
      this._layoutStep(label, before, T('change_a_test_button'));
    }
    _addMonitor(spec) {
      this._addTool({ id: uid(), type: 'monitor', what: spec.what, topic: spec.topic, target: spec.target || null,
        title: spec.title || (spec.what === 'mqtt' ? T('mqtt_2') : T('events')) + spec.topic }, spec.target, 280, 176, T('add_a_monitor'));
    }
    // leaving the debug panel for another drawer stops recording
    _fmtState(k, state) {
      const st = this._hass.states[k];
      try { return st && this._hass.formatEntityState ? this._hass.formatEntityState(Object.assign({}, st, { state: String(state) })) : String(state); } catch (e) { return String(state); }
    }
    // a box's state as the board shows it: the sandbox's while it's open, Home Assistant's otherwise
    _stOf(k) {
      if (!this._sbxOn()) {
        // (0.37.0rc3) on a saved version's tab an automation is on or off as the version has it, not as it is now
        const st = this._hass.states[k], it = st && this._ver && this._ver.snap && this._ver.snap.items && this._ver.snap.items[k];
        return it && it.dom === 'automation' && typeof it.on === 'boolean' && (st.state === 'on' || st.state === 'off') ? Object.assign({}, st, { state: it.on ? 'on' : 'off' }) : st;
      }
      const s = this._sbx.eng.get(k);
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
    _fitK(R) { const a = this._flowArea(); return Math.min((a.W - 2 * a.pad) / Math.max(1, R.x1 - R.x0), (a.H - 2 * a.pad) / Math.max(1, R.y1 - R.y0)); }
    // ---- the lenses (0.37.0, the rebuild's third phase): what the board is showing of the function. Now: as it is.
    // History: what ran and what changed (the drawer's debug mode, and Why? and a run's trace opened from it).
    // Sandbox: what would happen. Versions: what it was. A lens is the drawer's mode, so there is nothing to keep.
    _lensOf() {
      const st = this._dw.state, m = st && st.mode;
      // (History narrowed to one box is that box's History tab, not the lens)
      return m === 'sandbox' ? 'sandbox' : m === 'versions' ? 'versions' : (m === 'debug' && !this._dbgOnly()) || m === 'cause' || (m === 'frame' && st.back) ? 'history' : 'now';
    }
    // a lens pressed: the one showing pressed again, or Now, is back to the board as it is
    _lensGo(v) {
      const cur = this._lensOf();
      if (v === 'now' || v === cur) { if (cur !== 'now') this._closeDrawer(); return; }
      if (v === 'history') this._openDebug();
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
    // the config of the automation or script that holds an arrow, or why it can't be changed from here
    async _ownerCfg(owner) {
      const n = this._model && this._model.nodes.get(owner), dom = owner.split('.')[0], id = n && this._itemId(n);
      if (!n) return { err: T('it_isn_t_on_the') };
      if (!id) return { err: T('has_no_id_so_it', { name: n.name }) };
      let cfg;
      try { cfg = await this._api('GET', `config/${dom}/config/${encodeURIComponent(id)}`); }
      catch (e) {
        const nf = e && (e.status_code === 404 || /404|not.found/i.test(String(e.message || e.body || e.error || '')));
        return { err: nf ? T('is_set_up_in_yaml', { name: n.name, dom }) : T('could_not_read_its_config', { e: errText(e) }), n };
      }
      if (cfg && cfg.use_blueprint) return { err: T('comes_from_a_blueprint_its', { name: n.name }), n };
      return { cfg, id, dom, n, isScript: dom === 'script' };
    }
    _yamlWarn(dom) {
      return this._data.ui.yamlOk ? '' : `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${T('saving_writes_s_yaml_the', { dom })}</span></div>`;
    }
    // drawing an arrow: pick the box to connect to
    _canLink(n) {
      if (!n || n.kind === 'tool') return false;
      const k = n.key;
      return /^(automation|script)\./.test(k) || /^(event|nact):/.test(k) || TGT_RE.test(k) || (!k.includes(':') && !!this._hass.states[k]);
    }
    // which way an arrow between two boxes can go, and what it can mean
    _linkKinds(from, to) {
      const logic = (k) => /^(automation|script)\./.test(k);
      const ent = (k) => !k.includes(':') && !!this._hass.states[k];
      if (to.startsWith('automation.') && (ent(from) || /^(event|nact):/.test(from)) && !logic(from)) return { owner: to, other: from, kinds: /^(event|nact):/.test(from) ? ['trigger'] : ['trigger', 'condition'] };
      if (logic(from) && to.startsWith('script.')) return { owner: from, other: to, kinds: ['call'] };
      if (logic(from) && (ent(to) || TGT_RE.test(to))) return { owner: from, other: to, kinds: ['action'] };
      return null;
    }
    _linkKey(kind, isScript, cfg) {
      if (isScript) return 'sequence';
      const plural = { trigger: 'triggers', condition: 'conditions', action: 'actions', call: 'actions' }[kind], single = plural.slice(0, -1);
      return cfg[plural] == null && cfg[single] != null ? single : plural;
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
    // what to say when it wasn't all done; null when it was
    _applyWhy(r) {
      const nm = (w) => w.name || w.id;
      // (0.37.1) not known: said as that, with the way back (its step is in Undo)
      if (r.unsure && r.unsure.length) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_unsure', { name: nm(r.unsure[0]) });
      if (r.taken.length) return T('chg_taken', { name: nm(r.taken[0]), id: r.taken[0].id });
      if (r.stale.length) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_stale', { name: r.stale.map(nm).join(', ') });
      if (r.failed) return (r.done.length ? P('chg_part', r.done.length, { name: nm(r.failed) }) + ' ' : '') + T('chg_failed', { name: nm(r.failed), e: errText(r.error) });
      return null;
    }

    /* ---------- keyboard and screen readers (4.8) ---------- */
    // what each box is wired to, in words, for its accessible description
    _connText() {
      const m = this._model, out = new Map();
      if (!m) return out;
      const IN = { trigger: T('set_off_by'), condition: T('checks'), source: T('reads'), action: T('changed_by'), call: T('run_by'), tool: T('tested_or_listened_to_by') };
      const OUT = { trigger: T('sets_off'), condition: T('is_checked_by'), source: T('is_read_by'), action: T('changes'), call: T('runs'), tool: T('tests') };
      const list = (names) => (names.length > 4 ? T('and_more_2', { names: names.slice(0, 4).join(', '), n: names.length - 4 }) : names.join(', '));
      const vis = this._visibleKeys(), E = this._visEdges({ all: true });
      vis.forEach((k) => {
        const parts = [];
        const group = (edges, other, words) => {
          const by = new Map();
          edges.forEach((e) => { const n = m.nodes.get(other(e)); if (n) (by.get(e.role) || by.set(e.role, []).get(e.role)).push(n.name); });
          by.forEach((names, role) => parts.push(`${words[role] || role} ${list([...new Set(names)])}`));
        };
        // a check points into the automation: from the automation's side it checks the box
        group(E.filter((e) => e.to === k), (e) => e.from, Object.assign({}, IN, { condition: T('checks') }));
        group(E.filter((e) => e.from === k), (e) => e.to, OUT);
        if (parts.length) out.set(k, parts.join('. '));
      });
      return out;
    }
    // one box is in the tab order at a time; the arrow keys move between them
    _rove(key) {
      const el = key && this._els.get(key);
      if (!el) return;
      if (this._roveKey && this._roveKey !== key) { const o = this._els.get(this._roveKey); if (o) o.tabIndex = -1; }
      el.tabIndex = 0;
      this._roveKey = key;
    }
    // the box an arrow key leads to: along the arrows for left and right, else the nearest in that direction
    _navFrom(k, dir) {
      const m = this._model, n = m && m.nodes.get(k);
      if (!n) return null;
      const vis = this._visibleKeys(), E = this._visEdges({ all: true }), cx = (o) => o.x + o.w / 2, cy = (o) => o.y + o.h / 2;
      let cand = dir === 'right' ? E.filter((e) => e.from === k).map((e) => e.to) : dir === 'left' ? E.filter((e) => e.to === k).map((e) => e.from) : [];
      const into = this._secInto();
      cand = cand.filter((x) => x !== k && vis.has(x) && !into.has(x));
      if (!cand.length) {
        cand = [...vis].filter((x) => {
          if (into.has(x)) return false;
          const o = m.nodes.get(x);
          return x !== k && (dir === 'right' ? cx(o) > cx(n) + 10 : dir === 'left' ? cx(o) < cx(n) - 10 : dir === 'up' ? cy(o) < cy(n) - 10 : cy(o) > cy(n) + 10);
        });
      }
      const horiz = dir === 'left' || dir === 'right';
      const d = (x) => { const o = m.nodes.get(x), dx = Math.abs(cx(o) - cx(n)), dy = Math.abs(cy(o) - cy(n)); return horiz ? dx + dy * 2 : dy + dx * 2; };
      return cand.sort((a, b) => d(a) - d(b))[0] || null;
    }
    _boxKey(e, t) {
      const k = t && t.classList && t.classList.contains('node') ? t.dataset.key : null;
      if (!k) return false;
      const dirs = { ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up', ArrowDown: 'down' };
      if (dirs[e.key]) {
        e.preventDefault();
        const to = this._navFrom(k, dirs[e.key]);
        if (to) { this._select(to); this._inspFollow(true); this._rove(to); this._showBox(to); const el = this._els.get(to); if (el) el.focus(); }
        return true;
      }
      if (e.key === 'Enter') { e.preventDefault(); const n = this._model.nodes.get(k); if (n) this._editOrOpen(n); return true; }
      if (e.key === ' ') {
        e.preventDefault();
        this._select(this._sel === k ? null : k);
        this._inspFollow(true);
        // then Tab reaches the box's actions, in the panel
        return true;
      }
      if (e.key === 'Tab' && !e.shiftKey && k === this._sel && this._inspFocus()) { e.preventDefault(); return true; }
      return false;
    }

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
    }
    // an undo step that turned out to change nothing (an editor session saved back to where it started), taken off the top
    _historyDrop(step) {
      if (this._undoStack[this._undoStack.length - 1] !== step) return;
      this._undoStack.pop();
      this._renderUndo();
    }
    // the step on top changed what it does (a later save in the same editor session): what was undone can't be redone now
    _historyAmend() {
      this._redoStack = [];
      this._renderUndo();
    }
    _renderUndo() {
      if (!this._$) return;
      const u = this._undoStack[this._undoStack.length - 1], r = this._redoStack[this._redoStack.length - 1];
      const ub = this._$.board.querySelector('[data-act="undo"]'), rb = this._$.board.querySelector('[data-act="redo"]');
      const key = /Mac|iPhone|iPad/.test(navigator.platform || '') ? T('cmd') : T('ctrl');
      if (ub) { ub.disabled = !u || this._undoBusy; ub.title = u ? T('undo_z', { text: u.text, key }) : T('nothing_to_undo'); }
      if (rb) { rb.disabled = !r || this._undoBusy; rb.title = r ? T('redo_shift_z', { text: r.text, key }) : T('nothing_to_redo'); }
    }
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
    }
    async _undo() { await this._step(this._undoStack, this._redoStack, 'undo'); }
    async _redo() { await this._step(this._redoStack, this._undoStack, 'redo'); }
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
          await st[dir]();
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
    }
    // layout steps: moving boxes, Arrange, frames and notes restore the function's previous layout
    _snap(label) { const L = this._layout(label); return JSON.stringify({ nodes: L.nodes, frames: L.frames, notes: L.notes, tools: L.tools || [], keep: L.keep || [], dir: L.dir || 'right', pins: L.pins || [], panel: L.panel || null }); }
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
    }

    /* ---------- frames and notes ---------- */
    _addFrame() {
      const label = this._model.label, L = this._layout(label), c = this._center(), before = this._snap(label);
      const f = { id: uid(), title: T('new_frame'), x: Math.round(c.x - 270), y: Math.round(c.y - 170), w: 540, h: 340 };
      L.frames.push(f);
      this._save(); this._renderFrames();
      this._selectFrame(f.id);
      this._layoutStep(label, before, T('add_frame'));
    }
    _addNote() {
      const label = this._model.label, L = this._layout(label), c = this._center(), before = this._snap(label);
      const n = { id: uid(), text: '', x: Math.round(c.x - 120), y: Math.round(c.y - 50), w: 240 };
      L.notes.push(n);
      this._save(); this._renderNotes();
      this._layoutStep(label, before, T('add_note'));
      const ta = this._$.notes.querySelector(`textarea[data-nid="${n.id}"]`);
      if (ta) ta.focus();
    }
    _delFrame(id) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      // (0.37.1b5) a section (folded, its boxes hidden and its arrows drawn into it): the board is drawn again, so its
      // boxes and arrows show; before, only the frames were, and the boxes stayed hidden until something else redrew
      const sec = L.frames.some((f) => f.id === id && f.section);
      L.frames = L.frames.filter((f) => f.id !== id);
      if (this._selFrame === id) { this._selFrame = null; this._frameAlone = false; }
      this._save();
      if (sec) this._render(); else this._renderFrames();
      this._layoutStep(label, before, T('delete_frame'));
    }
    _delNote(id) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      L.notes = L.notes.filter((n) => n.id !== id);
      this._save(); this._renderNotes();
      this._layoutStep(label, before, T('delete_note'));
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
        ? `<b>${esc(l.name)}</b> ${T('is_already_a_function_on')}<div class="cbtns">${btn({ act: 'fn-goto', data: { label: l.label_id }, text: T('open_it') })}</div>`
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
    // what the board changes in Home Assistant, in this install's mode (also in strings.json and the README)
    _promise() {
      const full = this._full();
      const li = [
        T('creating_a_function_creates_a'),
        T('adding_or_removing_a_piece'),
        T('lm_promise'),
        T('pause_and_resume_turn_the'),
        T('pq_promise'),
        T('park_promise'),
        T('missing_promise'),
        T('new_automations_scripts_helpers_and'),
        T('hide_from_board_leaves_the'),
      ];
      if (full) {
        li.push(T('full_manager_is_on_the'));
        li.push(T('ver_promise_full'));
        li.push(T('kept_promise'));
        li.push(T('tests_full_manager_a_helper'));
        li.push(T('nb_promise'));
        li.push(T('tune_promise'));
        li.push(T('ts_promise'));
        li.push(T('ver_del_promise'));
      } else {
        li.push(T('this_install_is_set_to'));
      }
      li.push(T('the_debugger_watch_triggers_monitor'));
      li.push(T('show_node_red_flows_in'));
      li.push(T('ver_promise'));
      li.push(T('snap_promise'));
      li.push(T('every_change_is_shown_before'));
      li.push(T('privacy_promise'));
      return li;
    }
    _expText(x, got) {
      const nm = esc(this._checkName(x.id)), g = got == null ? '' : ' ' + T('chk_got', { got: esc(got) });
      if (x.k === 'state') return T('chk_x_state', { name: nm, state: esc(x.state) }) + g;
      if (x.k === 'ran') return T('chk_x_ran', { name: nm }) + g;
      if (x.k === 'stopped') return T('chk_x_stopped', { name: nm }) + g;
      return T('chk_x_notran', { name: nm }) + g;
    }
    // the function's own layout, not a version's open in a tab
    _liveLayout(label) { return this._data.layouts[label] || this._layout(label); }
    // how one item would be deleted, whether Undo can bring it back, and why not when it can't
    // fresh: read its registry entry whether or not the board's copy of the registry has it yet
    async _howDelete(id, fresh) {
      if (id.startsWith('device:')) return { id, name: this._mkNode(id, 'member').name, can: false, undo: false, why: T('devices_are_never_deleted_it') };
      const st = this._hass.states[id];
      const reg = this._entMap.has(id) || fresh ? await this._ws({ type: 'config/entity_registry/get', entity_id: id }, { optional: 'an entity set up in YAML has no registry entry', fallback: null }) : null;
      const name = (st && st.attributes.friendly_name) || (reg && (reg.name || reg.original_name)) || id;
      const base = { id, name, reg, can: false, undo: false };
      const dom = id.split('.')[0];
      if (['automation', 'script', 'scene'].includes(dom)) {
        const cid = reg && reg.unique_id;
        if (!cid) return Object.assign(base, { why: T('defined_in_yaml_without_an') });
        try {
          const cfg = await this._api('GET', `config/${dom}/config/${encodeURIComponent(cid)}`);
          return Object.assign(base, { can: true, undo: true, how: 'config', dom, cid, cfg, where: `${dom}s.yaml` });
        } catch (e) { return Object.assign(base, { why: T('defined_in_yaml_outside_s', { dom }) }); }
      }
      if (HELPER_DOMAINS.has(dom)) {
        const items = await this._ws({ type: dom + '/list' }, { optional: 'a helper domain not set up has no list of helpers', fallback: [] });
        const item = reg && (items || []).find((x) => x.id === reg.unique_id);
        if (item) return Object.assign(base, { can: true, undo: true, how: 'collection', dom, item, where: T('helpers_made_in_the_ui') });
        return Object.assign(base, { why: T('defined_in_yaml_configuration_yaml') });
      }
      if (reg && reg.config_entry_id && HELPER_PLATFORMS.has(reg.platform)) {
        const entries = await this._ws({ type: 'config_entries/get', domain: reg.platform }, { fallback: [] });
        const entry = (entries || []).find((x) => x.entry_id === reg.config_entry_id);
        const siblings = this._ents.filter((e) => e.config_entry_id === reg.config_entry_id).map((e) => e.entity_id);
        return Object.assign(base, { can: true, undo: false, how: 'entry', entryId: reg.config_entry_id, where: `${reg.platform} helper${entry ? ' "' + entry.title + '"' : ''}`, siblings, why: T('deleting_a_helper_set_up') });
      }
      return Object.assign(base, { why: T('not_an_automation_script_or') });
    }
    // (0.37.1, a third review: 01, 08) Who a delete plan is about (_howDelete's), whatever its entity id: a config by
    // its domain and id, a helper by its domain and id, a setup-flow helper by its entry
    _delIdent(p) {
      if (p.how === 'config') return { dom: p.dom, platform: (p.reg && p.reg.platform) || platformOf(p.dom), uid: String(p.cid) };
      if (p.how === 'collection') return { dom: p.dom, platform: (p.reg && p.reg.platform) || p.dom, uid: String(p.item.id) };
      if (p.how === 'entry') return { entry: p.entryId };
      return null;
    }
    // ... and what it is now, read now: found by who it is (never by what has its entity id), as _howDelete reads it,
    // and whether it is as `p` saw it (where it is, its config or settings, its registry settings). → { now, same, why }:
    // now null when it is gone. Throws when the registry couldn't be read (not known is never "gone")
    async _delNow(p) {
      const who = this._delIdent(p);
      if (!who) return { now: null, same: false, why: T('del_gone') };
      const list = await this._ws({ type: 'config/entity_registry/list' });
      const mine = who.entry ? (list || []).filter((e) => e.config_entry_id === who.entry) : sameIdentity(list, who.dom, who.platform, who.uid);
      const at = who.entry ? (mine.find((e) => e.entity_id === p.id) || mine[0]) : mine.length === 1 ? mine[0] : null;
      if (!who.entry && mine.length > 1) return { now: null, same: false, why: T('del_ambiguous') };
      if (!at) return { now: null, same: false, why: T('del_gone') };
      const now = await this._howDelete(at.entity_id, true);
      const sameWho = now.can && now.how === p.how && (p.how === 'config' ? String(now.cid) === who.uid : p.how === 'collection' ? String(now.item.id) === who.uid : now.entryId === who.entry);
      if (!sameWho) return { now: null, same: false, why: T('del_gone') };
      const regOf = (r) => { r = r || {}; return { name: r.name ?? null, icon: r.icon ?? null, area_id: r.area_id ?? null, labels: [...(r.labels || [])].sort(), categories: r.categories || {} }; };
      const body = (x) => (x.how === 'config' ? x.cfg : x.how === 'collection' ? Object.assign({}, x.item, { id: null }) : x.entryId);
      const why = now.id !== p.id ? T('del_renamed', { id: now.id }) : canon(body(now)) !== canon(body(p)) ? T('del_edited')
        : canon(regOf(now.reg)) !== canon(regOf(p.reg)) ? T('del_settings') : null;
      return { now, same: !why, why };
    }
    // what a reference reaches past its own name (0.16.2): an area, floor or label target, its entities (filtered as the
    // trigger or condition reads them); an action on a device, that device's entities of the action's domain. Where used
    // and the delete dialogs both ask; _reachPrep(refs) first, so the area, floor and label targets are resolved.
    async _reachPrep(refs) {
      const exKeys = (r) => (r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : []);
      await this._resolveTargets(refs.flatMap((r) => (TGT_RE.test(r.ref) ? [r.ref].concat(exKeys(r)) : [])));
    }
    _reached(r) {
      if (TGT_RE.test(r.ref)) return this._targetEntities(r.ref, r);
      if (r.role === 'action' && r.ref.startsWith('device:')) {
        if (r.act && (r.act.entity_id != null || (r.act.target && r.act.target.entity_id != null))) return [];
        const d = r.ref.slice(7);
        return this._ents.filter((x) => x.device_id === d && (!r.sdom || r.sdom === 'homeassistant' || x.entity_id.startsWith(r.sdom + '.'))).map((x) => x.entity_id);
      }
      return [];
    }
    // what uses what across the home (0.25.0, lib/uses.js): every automation and script read and analysed, their targets
    // resolved, what derived helpers read, the Node-RED flows last read and, with o.dash, the dashboards; then the
    // engine's index. o.cfg(e): a config as a version tab holds it. o.live(): false once the asker has moved on (null
    // then). `looked` says what was looked through, for the words ("Nothing the board looked through …").
    // (0.36.4, B08) `looked.complete` is false when anything couldn't be read (an automation's config, the helpers' sources,
    // a dashboard) or was cut to a cap: nothing is then said to be unused
    async _usesRead(o = {}) {
      const live = () => !o.live || o.live();
      // (0.37.1, a third review: 16) an automation or script turned off in the registry has no state, but its stored
      // config still names what it would use once it is turned back on: read too, and one that can't be is counted
      // as not read (so nothing is said to be unused on a look that missed it)
      const dormant = o.cfg ? [] : (this._ents || []).filter((e) => /^(automation|script)\./.test(e.entity_id) && e.disabled_by && !this._hass.states[e.entity_id]);
      // (0.37.1b3) the live ones counted once, before the wait: counted again after it, one added or removed
      // meanwhile moved the line between live and dormant by one
      const liveIds = this._logicIds(), nLive = liveIds.length;
      const ids = liveIds.concat(dormant.map((e) => e.entity_id));
      const cfgs = await Promise.all(liveIds.map((e) => (o.cfg ? o.cfg(e) : this._liveConfig(e))).concat(dormant.map((e) => this._dormantConfig(e))));
      if (!live()) return null;
      const known = (x) => this._known(x);
      // (0.37.1b2) dormant: turned off in the registry; what it uses counts as used, but it is no source of problems
      const logic = ids.map((e, i) => ({ id: e, cfg: cfgs[i] || null, refs: cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known).refs : [], dormant: i >= nLive }));
      await this._reachPrep(logic.flatMap((x) => x.refs));
      if (!live()) return null;
      let sources = {}, helpersOk = false;
      // (0.37.1, N51) helpers the integration couldn't look into (its answer for them is "nothing found", which is
      // not "reads nothing"): counted, and the read isn't complete, so nothing is called unused or unshared on it
      const srcUnread = [];
      if (this._storeMode === 'shared') {
        // (0.36.6, D35) every helper's sources, 500 at a time (the command's limit), not only the first 500
        // (0.37.1b5) and what has a state but no registry entry (a template sensor set up in YAML without a unique id):
        // what it reads was left out, so a helper only it reads was said to be used by nothing
        const all = this._ents.filter((e) => HELPER_PLATFORMS.has(e.platform)).map((e) => e.entity_id)
          .concat(Object.keys(this._hass.states).filter((id) => !this._entMap.has(id) && !/^(automation|script|scene)\./.test(id)));
        helpersOk = true;
        for (let i = 0; i < all.length; i += 500) {
          const r = await this._ws({ type: 'functions_board/sources', entity_ids: all.slice(i, i + 500) }, { fallback: null });
          if (!live()) return null;
          // (an answer that isn't the shape asked for is no answer)
          if (!r || !r.sources || typeof r.sources !== 'object' || Array.isArray(r.sources)) { helpersOk = false; continue; }
          Object.assign(sources, r.sources);
          if (Array.isArray(r.unread)) srcUnread.push(...r.unread);
        }
      }
      const dashboards = o.dash ? await this._readDashboards() : [];
      if (!live()) return null;
      // (0.36.8, C05) with the board's Node-RED switched on, its flows are read now (a read is kept a minute), not
      // taken from whenever a function last opened
      const nrOn = this._data.ui.nodered === true;
      const nr = nrOn ? await this._nodered() : this._nrState(), groups = (nr && nr.groups) || [];
      if (!live()) return null;
      const uses = buildUses({
        logic, reached: (r) => this._reached(r), states: this._hass.states, known,
        isGroup: (id) => { const e = this._entMap.get(id); return !!(e && e.platform === 'group'); },
        sources, nodered: groups, dashboards,
      });
      const read = logic.filter((x) => x.cfg).length, dashMissed = (dashboards && dashboards.missed) || 0;
      // (0.36.6, D30) Node-RED's integration is set up, but its flows weren't read just now (the board's Node-RED is off,
      // it couldn't be reached, or only an older read is kept): what they use isn't known
      // (0.36.8, C05) and, with the switch on, the Node-RED app is there but its flows weren't read just now (a read that
      // failed, or only one kept from earlier), whether or not Node-RED's own integration is set up
      const nrFresh = !!(nr && !nr.err && !nr.need && Array.isArray(nr.groups));
      const nrCompanion = !!(this._hass.config && (this._hass.config.components || []).includes('nodered'));
      const nrMissed = !nrFresh && (nrCompanion || (nrOn && !!(nr && nr.slug)));
      const looked = { logic: ids.length, read, helpers: helpersOk, nodered: groups.length > 0, nrMissed, nrWhy: nrMissed ? (nrOn ? 'read' : 'off') : null, dashboards: o.dash ? dashboards.length : null, dashMissed, srcUnread: srcUnread.length };
      looked.complete = read === ids.length && (this._storeMode !== 'shared' || helpersOk) && !dashMissed && !nrMissed && !srcUnread.length;
      return { uses, logic, dashboards, sources, looked };
    }
    // (0.37.1, a third review: 16) the stored config of an automation or script turned off in the registry (no state,
    // so not read the usual way): by its config id; null when there is none to read (set up in YAML, or a failure)
    async _dormantConfig(e) {
      const dom = e.entity_id.split('.')[0];
      if (e.unique_id == null) return null;
      try { return await this._api('GET', `config/${dom}/config/${encodeURIComponent(e.unique_id)}`, undefined, { optional: 'one set up in YAML has no stored config; it is counted as not read' }); }
      catch (x) { return null; }
    }
    // (0.36.4, B08; 0.37.2 for Where used too, N51) what couldn't be read of a _usesRead's look, in words ('' when all was)
    _lookedMissed(looked) {
      return [looked.read < looked.logic ? P('hh_missed_logic', looked.logic - looked.read) : '', this._storeMode === 'shared' && !looked.helpers ? T('hh_missed_helpers') : '', looked.srcUnread ? P('hh_missed_src', looked.srcUnread) : '',
        looked.dashMissed ? P('hh_missed_dash', looked.dashMissed) : '', looked.nrMissed ? (looked.nrWhy === 'read' ? T('hh_missed_nr_read') : T('hh_missed_nr')) : ''].filter(Boolean).join(', ');
    }
    // every dashboard's config, read only (0.25.0; Replace reads them the same way): the default one and those listed.
    // One Home Assistant makes by itself has no config: left out
    async _readDashboards() {
      const list = await this._ws({ type: 'lovelace/dashboards/list' }, { optional: 'dashboards are only looked through; a list that can\'t be read is counted', fallback: null });
      const out = [];
      // (0.36.4, B08) one that couldn't be read is counted (out.missed), not taken as having nothing on it
      out.missed = Array.isArray(list) ? 0 : 1;
      for (const d of [{ url_path: null, title: T('rep_dash_default') }].concat(Array.isArray(list) ? list : [])) {
        let cfg = null;
        try { cfg = await this._ws({ type: 'lovelace/config', url_path: d.url_path }, { optional: 'a dashboard Home Assistant makes by itself has no config to read; any other failure is counted' }); }
        catch (e) { if (!(e && e.code === 'config_not_found')) out.missed++; }
        if (cfg && typeof cfg === 'object' && !cfg.strategy) out.push({ id: d.url_path || 'default', path: d.url_path || 'lovelace', title: d.title || d.url_path || T('rep_dash_default'), cfg });
      }
      return out;
    }
    _nameOf(id) { const st = this._hass.states[id], e = this._entMap.get(id); return (st && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id; }
    // why a piece of a function deleted with its items stays (0.11.0): it's also in another function, something
    // outside this one uses it, or deleting it would delete something that isn't in this function (a helper set up
    // with others). It stays, and only leaves this function; null when it may go
    // plain: the reason alone, for a piece that stays anyway (restore rewriting what's also elsewhere)
    _sharedWhy(p, label, mine, imp, plain) {
      const ids = [p.id].concat(p.siblings || []), fset = new Set(this._data.functions.filter((l) => l !== label)), other = new Set();
      ids.forEach((id) => {
        const e = this._entMap.get(id);
        ((e && e.labels) || []).forEach((l) => { if (fset.has(l)) other.add(this._fnName(l)); });
      });
      const fns = [...other].join(', '), names = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? T('and_more', { n: list.length - 3 }) : '');
      if (other.size) return plain ? T('shared_also_in', { fns }) : T('stays_also_in', { fns });
      // (0.27.0) from the uses engine: what keeps it (automations and scripts, helpers reading it, groups and scenes,
      // Node-RED flows); a dashboard showing it only asks (impactOf's ask)
      const keep = (imp && imp.keep) || [];
      const users = names(keep.map((u) => this._impactWho(u)));
      if (keep.length) return plain ? T('shared_used_by', { names: users }) : T('stays_used_by', { names: users });
      // (0.36.4, B08) not everything could be read: what uses it isn't known, so it stays
      if (!imp || imp.incomplete) return plain ? null : T('stays_unread');
      if (plain) return null;
      const with_ = (p.siblings || []).filter((x) => x !== p.id && !mine.includes(x));
      if (with_.length) return T('stays_set_up_with', { names: names(with_.map((x) => this._nameOf(x))) });
      return null;
    }
    // (0.27.0) the functions an item is in
    // (0.38.0) the function a piece is parked for (its label, by the parking label the piece has), or null. A parked
    // piece gave up the function's label for the function's own parking label: in no function, on purpose
    _parkedFor(k) {
      const parking = this._sync.parking || {};
      const reg = k.startsWith('device:') ? this._devMap.get(k.slice(7)) : this._entMap.get(k);
      const lid = ((reg && reg.labels) || []).find((l) => parking[l]);
      return lid ? parking[lid] : null;
    }
    _fnsOfKey(k) {
      const fset = new Set(this._data.functions);
      const reg = k.startsWith('device:') ? this._devMap.get(k.slice(7)) : this._entMap.get(k);
      return ((reg && reg.labels) || []).filter((l) => fset.has(l));
    }
    // Impact Preview (0.27.0, lib/impact.js): who uses these, outside what goes with them, from the uses engine.
    // _impactRead once per dialog (dash: the dashboards too); _impactFor per item
    async _impactRead(dash = true) { return this._usesRead({ dash }); }
    // (0.36.4, B08) incomplete: not everything could be read, so "nothing uses it" isn't known
    _impactFor(read, ids, skip) { return Object.assign(impactOf(ids, read.uses, { skip, fnsOf: (k) => this._fnsOfKey(k) }), { incomplete: !(read.looked && read.looked.complete) }); }
    _impactWho(u) {
      if (u.kind === 'nodered') return T('node_red_named', { name: u.name });
      if (u.kind === 'dashboard') return T('imp_on_dash', { title: u.title });
      return this._nameOf(u.who);
    }
    // the list, by function: "In Garage: Garage: left open (automation), Open minutes (helper)"
    _impactHtml(imp, lead) {
      if (imp && imp.incomplete && !imp.total) return `<div class="dwarn impprev"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(T('imp_incomplete'))}</p></div></div>`;
      if (!imp || !imp.total) return '';
      const kind = (u) => (u.kind === 'logic' ? (u.who.startsWith('script.') ? T('imp_k_script') : T('imp_k_auto')) : u.kind === 'helper' ? T('imp_k_helper') : u.kind === 'group' ? T('imp_k_group') : u.kind === 'nodered' ? T('node_red') : T('imp_k_dash'));
      const groups = imp.byFn.map(([fn, us]) => `<li><b>${esc(fn ? T('cz_in_fn', { fn: this._fnName(fn) }) : T('imp_no_fn'))}</b>: ${us.map((u) => `${esc(u.kind === 'nodered' ? u.name : u.kind === 'dashboard' ? u.title : this._nameOf(u.who))} <span class="ik">(${esc(kind(u))})</span>`).join(', ')}</li>`).join('');
      return `<div class="dwarn impprev"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${lead}${imp.total > 1 ? ' ' + esc(P('imp_n_users', imp.total)) : ''}</p><ul class="implist">${groups}</ul></div></div>`;
    }
    // the function's own categories, and whether anything outside `ids` is filed under them
    async _fnCategories(label, ids) {
      const L = this._data.layouts[label] || {}, cats = L.categories || {}, out = [];
      const name = this._fnName(label).toLowerCase();
      for (const scope of ['automation', 'script', 'helpers']) {
        let cid = cats[scope];
        const list = await this._ws({ type: 'config/category_registry/list', scope }, { fallback: [] });
        const c = (list || []).find((x) => x.category_id === cid) || (list || []).find((x) => String(x.name).toLowerCase() === name);
        if (!c) continue;
        cid = c.category_id;
        const inIt = this._ents.filter((e) => (e.categories || {})[scope] === cid);
        const mine = inIt.filter((e) => (e.labels || []).includes(label) || ids.includes(e.entity_id));
        out.push({ scope, id: cid, name: c.name, icon: c.icon || null, members: inIt.map((e) => e.entity_id), free: inIt.length === mine.length });
      }
      return out;
    }
    // put deleted items back, with their registry settings (name, icon, labels, area, categories, entity id): through
    // the restore engine (0.22.0), as a snapshot is put back. Returns the items put back.
    // (0.37.1b6) map: the ids of labels and categories made again by the same change set (a function deleted with its
    // items: the label and its categories come back under new ids), for the item's own labels and categories
    async _restoreItems(done, force, map) {
      const target = {}, keyOf = new Map(), back = [], regOnly = new Set(), m = map || ((x) => x);
      // (0.37.1, a fourth review: 11) made again already, only its settings (labels, categories, name, area) left: only
      // those are put back (it was made again a second time)
      for (const p of done.filter((x) => x.undo && x.cfgBack)) {
        try { await this._delRegBack(p, force, map); delete p.notBack; delete p.cfgBack; delete p.made; delete p.want; back.push(p); regOnly.add(p); } catch (e) { p.notBack = T('del_reg_not_back', { e: errText(e) }); }
      }
      for (const p of done) {
        if (!p.undo || p.cfgBack || back.includes(p)) continue;
        let key = null;
        if (p.how === 'config') { key = p.dom + ':' + p.id; target[key] = { dom: p.dom, entity_id: p.id, id: p.cid, cfg: p.cfg }; }
        else if (p.how === 'collection' && VER_HELPERS.has(p.dom)) {
          const cfg = Object.assign({}, p.item); delete cfg.id;
          key = `helper:${p.dom}:${p.item.id}`; target[key] = { dom: p.dom, id: String(p.item.id), cfg };
        }
        if (!key) continue;
        keyOf.set(p, key);
        const r = p.reg || {};
        // (0.22.2: a scene made in the UI is registered by the 'homeassistant' platform)
        target['entity:' + p.id] = { entity_id: p.id, platform: r.platform || (p.dom === 'scene' ? 'homeassistant' : p.dom), unique_id: p.how === 'config' ? p.cid : String(p.item.id), name: r.name || null, icon: r.icon || null, area_id: r.area_id || null, labels: (r.labels || []).map(m), categories: Object.fromEntries(Object.entries(r.categories || {}).map(([sc, c]) => [sc, m(c)])) };
      }
      const res = keyOf.size ? await restoreApply(restorePlan(target, {}), this._w) : { done: [], failed: [], skipped: [], held: [], made: {} };
      for (const [p, key] of keyOf) {
        if (!res.done.includes(key)) {
          // (0.37.1, a third review: 11) why it didn't come back, for the message
          const f = (res.failed || []).find((x) => x.key === key || x.key === 'entity:' + p.id);
          p.notBack = f ? f.error : T('del_not_back');
          continue;
        }
        // a helper made again has a new id: deleting it again (Redo) deletes that one
        if (p.how === 'collection' && res.made[p.dom + ':' + p.item.id]) p.item = Object.assign({}, p.item, { id: res.made[p.dom + ':' + p.item.id] });
        // (0.37.1, a fourth review: 11) made again, its settings refused: not back yet, and said (it said "Undone" with
        // its labels gone); Undo again puts back only those
        // (0.37.1, a fifth review: 11) also when its entry wasn't found in time to put them on (skipped), or they were
        // held: not back until they are on. What Undo made is read now, before anyone else can change it: what an
        // Undo again compares with, and what Redo later compares with (never what is there by then)
        const ek = 'entity:' + p.id, ef = (res.failed || []).find((x) => x.key === ek);
        if (ef || (res.skipped || []).includes(ek) || (res.held || []).some((h) => h.key === ek)) {
          p.cfgBack = true;
          p.want = Object.assign({}, p.reg || {});
          p.made = await this._delMade(p, this._delSent(p, key, target, res));
          p.notBack = ef ? T('del_reg_not_back', { e: ef.error }) : T('del_reg_late');
          continue;
        }
        delete p.notBack;
        back.push(p);
      }
      // (0.37.1, a third review: 01, 08) what Redo compares with is what was put back, as read now (Home Assistant's
      // own form of it, where it is), not what was deleted. (0.37.1, a fifth review: 11) Not for one only its settings
      // were put back on now: that was made earlier, and what is there now may be someone else's since
      // (0.37.1, a sixth review: 11) ... and only where it is what Undo sent: a change another editor made while Undo
      // ran (after its write, before this read) is not taken for Undo's own. Then Redo compares with what was sent, and
      // asks (it deleted their change). Home Assistant's own forms of the same thing are no difference
      for (const p of back) {
        if (regOnly.has(p)) continue;
        const key = keyOf.get(p), sent = this._delSent(p, key, target, res), want = this._delRegOf(target['entity:' + p.id]);
        try {
          const r = await this._delNow(p);
          if (!r.now) continue;
          const body = r.now.how === 'config' ? r.now.cfg : Object.assign({}, r.now.item, { id: null });
          const asSent = sent != null && this._delAsSent(p.dom, body, sent);
          const regSame = canon(this._delRegOf(r.now.reg)) === canon(want);
          Object.assign(p, { id: r.now.id, name: r.now.name, cid: r.now.cid, siblings: r.now.siblings,
            reg: regSame ? r.now.reg : Object.assign({}, r.now.reg, want),
            cfg: p.how === 'config' ? (asSent ? r.now.cfg : sent) : p.cfg,
            item: p.how === 'collection' ? (asSent ? r.now.item : Object.assign({}, sent, { id: r.now.item.id })) : r.now.item });
        } catch (e) { /* compared as deleted: Redo then asks */ }
      }
      return back;
    }
    // (0.37.1, a sixth review: 11) what Undo sent to make a deleted item again: a config as saved (a label made again
    // under a new id in it), a helper's settings; null when not known
    _delSent(p, key, target, res) {
      if (p.how === 'config') return ((res && res.wrote) || {})[key] || (target[key] && target[key].cfg) || null;
      if (p.how === 'collection') return (target[key] && target[key].cfg) || null;
      return null;
    }
    // ... and whether what is read is that: a config field for field (its id aside), what makes an automation or
    // script behave in Home Assistant's equivalent forms (a singular key, one step without a list); a helper's settings
    // as sent, anything it keeps besides empty
    _delAsSent(dom, got, sent) {
      if (!got || typeof got !== 'object' || !sent) return false;
      const blank = (x) => x === undefined || x === null || x === '';
      const keys = new Set([...Object.keys(got), ...Object.keys(sent)].filter((k) => k !== 'id'));
      if (dom !== 'automation' && dom !== 'script' && dom !== 'scene') return [...keys].every((k) => (k in sent ? canon(got[k]) === canon(sent[k]) : blank(got[k])));
      const behave = dom === 'scene' ? null : new Set(['triggers', 'trigger', 'conditions', 'condition', 'actions', 'action', 'sequence', 'mode', 'max', 'max_exceeded', 'variables', 'trigger_variables', 'fields', 'use_blueprint']);
      if (behave && verBehaves(got) !== verBehaves(sent)) return false;
      return [...keys].every((k) => (behave && behave.has(k)) || (blank(got[k]) && blank(sent[k])) || canon(got[k]) === canon(sent[k]));
    }
    // (0.37.1, a fifth review: 11) a deleted item's registry entry now, found by who it is: null when there is none
    // (not registered yet); throws when more than one answers, or the list couldn't be read
    async _delEntry(p) {
      const who = this._delIdent(p);
      const mine = sameIdentity((await this._ws({ type: 'config/entity_registry/list' })) || [], who.dom, who.platform, who.uid);
      if (mine.length > 1) throw new Error(T('del_ambiguous'));
      return mine[0] || null;
    }
    // ... its config (or a helper's settings, without its id) now: null when Home Assistant says it isn't there; throws
    // when it couldn't be read
    async _delBody(p) {
      if (p.how === 'config') {
        try { return await this._api('GET', `config/${p.dom}/config/${encodeURIComponent(p.cid)}`, undefined, { optional: 'read to compare with what Undo made' }); } catch (e) { if (isNotFound(e)) return null; throw e; }
      }
      const x = ((await this._ws({ type: p.dom + '/list' })) || []).find((y) => String(y.id) === String(p.item.id));
      return x ? Object.assign({}, x, { id: null }) : null;
    }
    // ... and what Undo made of it, read as soon as it was made: { body, reg }. A registry entry not there yet is a new
    // entry's own settings (no name, icon or area, no labels or categories). Either that couldn't be read is null
    // (0.37.1, a sixth review: 11) never what is read in place of what was sent: a config changed by someone else
    // while Undo ran is not what Undo made, so what was sent stands for it, and Undo again asks. Its registry entry is a
    // new one's own settings, whatever is read (the registry step didn't run): who it is, from the read
    async _delMade(p, sent) {
      const made = { body: null, reg: null };
      try { const now = await this._delBody(p); made.body = now != null && sent != null && !this._delAsSent(p.dom, now, sent) ? sent : now; } catch (e) { made.body = null; }
      try { const e = await this._delEntry(p); made.reg = Object.assign(e ? { entity_id: e.entity_id } : {}, this._delRegOf(null)); } catch (e) { made.reg = null; }
      return made;
    }
    _delRegOf(r) { r = r || {}; return { name: r.name ?? null, icon: r.icon ?? null, area_id: r.area_id ?? null, labels: [...(r.labels || [])].sort(), categories: r.categories || {} }; }
    // (0.37.1, a fourth review: 11) a deleted item made again whose settings weren't put back: they go back on it,
    // found by who it is (one thing with its identity, or nothing is written)
    // (0.37.1, a fifth review: 11) as Undo left it, field by field: a name, icon, area or category someone set since is
    // kept (it was cleared to the deleted one's), and labels are only added. Its config changed since: only with Undo
    // anyway (force), and then still never taken for what Undo made
    async _delRegBack(p, force, map) {
      const m = map || ((x) => x), w0 = p.want || p.reg || {};
      const want = Object.assign({}, w0, { labels: (w0.labels || []).map(m), categories: Object.fromEntries(Object.entries(w0.categories || {}).map(([sc, c]) => [sc, m(c)])) });
      const made = p.made || {}, base = made.reg || this._delRegOf(null);
      if (!force && (made.body == null || made.reg == null || canon(await this._delBody(p)) !== canon(made.body))) throw Object.assign(new Error(T('del_edited')), { code: 'stale' });
      const e = await this._delEntry(p);
      if (!e) throw new Error(T('del_not_back'));
      const now = this._delRegOf(e), msg = { entity_id: e.entity_id };
      ['name', 'icon', 'area_id'].forEach((f) => { const w = want[f] ?? null; if (canon(now[f]) !== canon(w) && canon(now[f]) === canon(base[f])) msg[f] = w; });
      const labels = [...new Set(now.labels.concat(want.labels || []))];
      if (labels.length !== now.labels.length) msg.labels = labels;
      const cats = {};
      Object.entries(want.categories || {}).forEach(([sc, id]) => { if (now.categories[sc] !== id && (now.categories[sc] ?? null) === ((base.categories || {})[sc] ?? null)) cats[sc] = id; });
      if (Object.keys(cats).length) msg.categories = Object.assign({}, now.categories, cats);
      // its old entity id back, unless it was renamed since Undo made it
      let id = e.entity_id;
      if (e.entity_id !== p.id && (!base.entity_id || base.entity_id === e.entity_id)) {
        const ok = await this._w.registry('entity', 'update', Object.assign({ new_entity_id: p.id }, msg), { optional: 'Home Assistant refuses an entity id already taken', fallback: false });
        if (ok !== false) id = p.id;
        else if (Object.keys(msg).length > 1) await this._w.registry('entity', 'update', msg);
      } else if (Object.keys(msg).length > 1) await this._w.registry('entity', 'update', msg);
      // what Redo compares with: as Undo made it, with these settings on (never what is there now)
      p.id = id;
      p.reg = Object.assign({}, e, msg, { entity_id: id });
      delete p.reg.new_entity_id;
      if (p.how === 'config') p.cfg = made.body;
      else if (p.how === 'collection') p.item = made.body ? Object.assign({}, made.body, { id: p.item.id }) : { id: p.item.id, unknown: true };
    }
    async _undoDelete(items, map) {
      const todo = items.filter((p) => p.undo && !p.isBack);
      const back = await this._restoreItems(todo, !!this._confirmStep, map);
      back.forEach((p) => { p.isBack = true; });
      const left = todo.filter((p) => !p.isBack);
      if (left.length) throw Object.assign(new Error(T('del_undo_left', { list: left.map((p) => p.name + (p.notBack ? ': ' + p.notBack : '')).join('; ') })), { code: 'not_back' });
    }
    // ... and its Redo: only what Undo put back, found by who it is, and only while it is as Undo left it (force: "Redo
    // anyway", which still deletes only that thing, wherever it is now). Anything not deleted is an error, saying why
    async _redoDelete(items, force) {
      const r = await this._deleteItems(items.filter((p) => p.isBack), { force });
      if (r.failed.length) throw Object.assign(new Error(T('del_redo_left', { list: r.failed.join('; ') })), { code: 'not_deleted' });
    }
    // ... and the check before either: Undo, what isn't back is still gone (by who it is) and nothing has its entity
    // id; Redo, what is back is as Undo left it
    async _delCheck(items, dir) {
      for (const p of items) {
        if (dir === 'undo' && p.undo && !p.isBack) {
          // (made again by this step already: only its settings are left to put back) (0.37.1, a fifth review: 11)
          // while it is as Undo made it: its config, and its registry settings; changed since, it asks. What Undo
          // made couldn't be read: it can't tell, and says so
          if (p.cfgBack) {
            const made = p.made || {};
            if (made.body == null || made.reg == null) throw new Error(T('del_made_unknown'));
            if (canon(await this._delBody(p)) !== canon(made.body)) return false;
            const e = await this._delEntry(p);
            if (e && (canon(this._delRegOf(e)) !== canon(this._delRegOf(made.reg)) || (made.reg.entity_id && made.reg.entity_id !== e.entity_id))) return false;
            continue;
          }
          if ((await this._delNow(p)).now) return false;
          if (this._hass.states[p.id] && (await this._ws({ type: 'config/entity_registry/get', entity_id: p.id }, { optional: 'deleted: this is the step that deleted it', fallback: null }))) return false;
        }
        if (dir === 'redo' && p.isBack && !(await this._delNow(p)).same) return false;
      }
      return true;
    }
    // (0.37.1b6) items deleted by the item engine (_deleteItems), as one undo step of their own: Undo puts them back
    // through the restore engine and Redo deletes them again, each by who it is, checked first (_delCheck)
    _itemsStep(done, label, text) {
      this._history(this._rec().wrap({
        label, text,
        check: (dir) => this._delCheck(done, dir),
        undo: () => this._undoDelete(done),
        redo: () => this._redoDelete(done, !!this._confirmStep),
      }));
    }
    async _runItemDelete(d) {
      const p = d.plan[0], label = d.label;
      const { done, failed } = await this._deleteItems(d.plan);
      if (!done.length) { this._toast(T('could_not_delete', { failed: failed.join('; ') })); return; }
      if (this._model && this._model.nodes.has(p.id)) this._select(null);
      // (0.37.1, a third review: 01, 11) Undo and Redo by who it is: Redo never deletes what has its entity id since
      // (it deleted another automation), and an Undo that put nothing back says so and stays
      this._itemsStep(done, label, T('delete', { name: p.name }));
      this._store.changed('cfg:');
      this._toast(T('deleted_2', { name: p.name }), p.undo ? [{ text: T('undo'), fn: () => this._undo() }] : []);
    }
    // (0.37.1b6, one undo path) one change set: the items (the item engine's own step: what it deletes is kept and put
    // back by the restore engine), the label taken off everything that has it, the categories with what is filed under
    // them, all through the Recorder. Undo makes the label and categories again (new ids, which the items put back and
    // the board's own data follow) and puts them back on what had them; each is checked first (a label of its name made
    // since, something new given it). Before, Undo was written here, re-labelling by hand with failures ignored, and Redo
    // deleted the label whatever had it since
    async _runFnDelete(d) {
      const label = d.label, lab = this._labelMap.get(label), name = lab ? lab.name : label;
      const layout = this._data.layouts[label] ? JSON.parse(JSON.stringify(this._data.layouts[label])) : null;
      const pos = this._data.functions.indexOf(label);
      const savedChecks = this._checksOf(label).map((c) => JSON.parse(JSON.stringify(c)));
      const rec = this._rec(), cur = () => rec.idOf(label);
      let items = [];
      // 1. the items, when asked
      if (d.withItems && d.plan.length) {
        const r = await this._deleteItems(d.plan);
        items = r.done;
        if (r.failed.length) this._toast(T('some_items_could_not_be', { failed: r.failed.join('; ') }));
        // (0.37.2, a review: R5) whatever of them didn't come back keeps this step in Undo (Undo again puts back only
        // those), while the rest of Undo goes on and the function comes back. Before, the error was caught and the step
        // taken as undone: the next Undo acted on an unrelated change
        if (items.length) {
          rec.note({
            check: (dir) => this._delCheck(items, dir),
            undo: async () => { try { await this._undoDelete(items, (x) => rec.idOf(x)); } catch (e) { throw Object.assign(e, { carryOn: true }); } },
            redo: () => this._redoDelete(items, !!this._confirmStep),
          });
        }
      }
      // 2. the label (Home Assistant takes it off every entity, device and area)
      // (0.36.11, J04) if that fails, the function stays as it is, but its items above are deleted all the same: that
      // much is an undo step of its own, and the message says what was and wasn't done
      // (0.37.2, R7) the items this step puts back itself have the label again after Undo: never "something new" to Redo
      const ours = async () => items.filter((p) => p.isBack).map((p) => p.id);
      try { await rec.registry('label', 'delete', { label_id: label }, { strip: true, ours }); } catch (e) {
        // (0.37.2, R6) no answer came, and whether the label went couldn't be read: its step is kept with the rest
        const kept = this._keep(rec, { label, text: e && e.code === 'unknown_outcome' ? T('delete', { name }) : T('fn_del_items_step', { count: P('n_items', items.length), name }) });
        if (kept) this._store.changed('cfg:');
        this._toast(items.length ? T('fn_del_part', { count: P('n_items', items.length), name, e: errText(e) }) : T('could_not_delete_2', { message: errText(e) }), items.some((p) => p.undo) ? [{ text: T('undo'), fn: () => this._undo() }] : []);
        return;
      }
      // 3. the categories (Home Assistant un-files whatever is still in them)
      const catErrs = [];
      for (const c of d.dropCats ? d.cats : []) {
        try { await rec.registry('category', 'delete', { scope: c.scope, category_id: c.id }, { strip: true, ours }); } catch (e) { catErrs.push(`${c.name || c.id}: ${errText(e)}`); }
      }
      // (0.38.0) its parking label goes with it: what was parked for the function stays in Home Assistant as it is, in
      // no function (the dialog says so); Undo makes the label again and puts it back on them, with the function
      const park = Object.keys(this._sync.parking || {}).find((lid) => this._sync.parking[lid] === label && this._labelMap.has(lid));
      if (park) { try { await rec.registry('label', 'delete', { label_id: park }, { strip: true, ours: async () => [] }); } catch (e) { catErrs.push(`${(this._labelMap.get(park) || {}).name || park}: ${errText(e)}`); } }
      // 4. the board's own data: off now, back with Undo under the label's new id
      const off = () => { const id = cur(); this._takeOff(id); delete this._data.layouts[id]; this._setChecks(id, []); this._save(); };
      // (0.37.2, a recheck: F3) what is there already (kept by a Redo that found it changed on another board) stays
      const put = () => {
        const id = cur();
        if (layout && !this._data.layouts[id]) { const L = cleanLayout(layout); if (L.categories) L.categories = Object.fromEntries(Object.entries(L.categories).map(([sc, c]) => [sc, rec.idOf(c)])); this._data.layouts[id] = L; }
        if (savedChecks.length && !this._checksOf(id).length) this._setChecks(id, savedChecks);
        if (!this._data.functions.includes(id)) this._data.functions.splice(Math.max(0, pos), 0, id);
        this._data.ui.current = id;
        this._save();
      };
      // (0.37.2, a review: R4) the board's own data, as Undo put it back, is what Redo takes off: a check saved or the
      // layout changed since (on another board) and Redo asks, rather than delete it with the function
      let restored = null, boardBack = false;
      // (its view, and the marks of a label gone a moment, aren't the board's data changing)
      const ownNow = () => { const id = cur(), L = Object.assign({}, this._data.layouts[id] || {}); delete L.view; delete L.gone; delete L.goneFn; return canon({ checks: this._checksOf(id), layout: L }); };
      rec.note({ check: async (dir) => dir !== 'redo' || restored == null || ownNow() === restored, undo: async () => {}, redo: async () => {} });
      off();
      const kept = this._keep(rec, {
        label: { get: cur }, text: T('delete', { name }),
        onUndo: async () => {
          // (0.37.2, a recheck: F1) put back once: Undo again after part of it stopped finishes the items, and what was
          // changed on another board meanwhile stays (it put the old checks over a newer one), for Redo to ask about
          if (!boardBack) { put(); restored = ownNow(); boardBack = true; }
          // (0.37.2, R3) a holder that is gone, or whose entity id another thing has now, is left alone and said
          const left = rec.unresolved.splice(0);
          if (left.length) this._toast(T('fn_undo_unresolved', { list: [...new Set(left.map((x) => x.who))].join(', ') }));
          await this._loadRegistries();
        },
        // (0.37.2, a recheck: F3) checked again here, after Home Assistant was changed: changed on another board while
        // Redo ran, the board's own data is kept (the function only leaves the list), said; Undo brings it back with it
        onRedo: async () => {
          if (restored != null && ownNow() !== restored) { this._takeOff(cur()); this._save(); if (kept) kept.said = T('fn_redo_kept', { name }); } else off();
          boardBack = false;
          await this._loadRegistries();
        },
      });
      await this._loadRegistries();
      this._renderList();
      // (0.37.0) deleted from a page (Home's column), the page stays; with no functions left there is no Home
      if (this._page && this._data.functions.length) { if (this._model && this._model.label === label) { this._model = null; this._clearWorld(); } this._pageSync(); }
      else if (this._data.ui.current) this._open(this._data.ui.current); else { this._leavePage(); this._model = null; this._clearWorld(); this._renderHeader(); this._setEmpty(); }
      this._toast([T('deleted', { name, extra: items.length ? T('and', { count: P('n_items', items.length) }) : '' }), catErrs.length ? T('fn_del_cats_left', { list: catErrs.join('; ') }) : '', d.snapSaid || ''].filter(Boolean).join(' '), [{ text: T('undo'), fn: () => this._undo() }]);
    }

    /* ---------- types ---------- */
    _scopeOf(id) {
      const d = id.split('.')[0];
      if (d === 'automation') return 'automation';
      if (d === 'script') return 'script';
      const reg = this._entMap.get(id);
      if (HELPER_DOMAINS.has(d) || (reg && HELPER_PLATFORMS.has(reg.platform))) return 'helpers';
      return null;
    }
    _tagOf(key) {
      if (key.startsWith('device:')) return T('device');
      if (key.startsWith('svc:')) return T('action');
      if (key.startsWith('event:')) return T('event');
      if (key.startsWith('mqtt:')) return T('mqtt');
      if (key.startsWith('nact:')) return T('button');
      if (key.startsWith('nr:')) return T('node_red');
      if (TGT_RE.test(key)) return TYPE[key.slice(0, key.indexOf(':'))];
      const s = this._scopeOf(key);
      if (s === 'automation') return T('automation');
      if (s === 'script') return T('script');
      if (s === 'helpers') return T('helper');
      const d = key.split('.')[0];
      return TYPE[d] || d.replace(/_/g, ' ');
    }
    _countText(ids) {
      const c = { a: 0, s: 0, h: 0, o: 0 };
      ids.forEach((id) => { const t = this._scopeOf(id); if (t === 'automation') c.a++; else if (t === 'script') c.s++; else if (t === 'helpers') c.h++; else c.o++; });
      const p = [];
      if (c.a) p.push(P('n_automations', c.a));
      if (c.s) p.push(P('n_scripts', c.s));
      if (c.h) p.push(P('n_helpers', c.h));
      if (c.o) p.push(c.o + ' other');
      return p.join(' · ');
    }
    _memRow(i, c, id) {
      const st = this._hass.states[id], e = this._entMap.get(id), can = this._canLabel(id);
      const name = (st && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id;
      const other = ((e && e.labels) || []).filter((l) => this._data.functions.includes(l)).map((l) => this._fnName(l));
      const inFn = c.fn && can && !c.missing.includes(id);
      return `<label class="mrow ${can ? '' : 'nolab'}"><input type="checkbox" data-cmem="${i}" data-id="${esc(id)}" ${can && c.keep.has(id) ? 'checked' : ''} ${inFn || !can ? 'disabled' : ''}>`
        + `<span class="tag">${esc(this._tagOf(id))}</span><span class="mn"><b>${esc(name)}</b>`
        + `<small>${esc(id)}${can ? '' : T('can_t_be_added_no')}${other.length ? ` ${T('already_in', { other: esc(other.join(', ')) })}` : ''}</small></span></label>`;
    }
    // only items in the entity or device registry can carry a label (a YAML automation without id: can't)
    _canLabel(id) { return id.startsWith('device:') || this._entMap.has(id); }
    async _catGroups() {
      const scopes = ['automation', 'script', 'helpers'];
      const lists = await Promise.all(scopes.map((s) => this._ws({ type: 'config/category_registry/list', scope: s }, { fallback: [] })));
      const byId = new Map();
      scopes.forEach((s, i) => (lists[i] || []).forEach((c) => byId.set(s + ':' + c.category_id, c)));
      const byName = new Map();
      this._ents.forEach((e) => Object.entries(e.categories || {}).forEach(([scope, cid]) => {
        const c = byId.get(scope + ':' + cid);
        if (!c) return;
        const k = String(c.name).toLowerCase();
        if (!byName.has(k)) byName.set(k, { name: c.name, icon: c.icon || null, members: new Set() });
        byName.get(k).members.add(e.entity_id);
      }));
      return [...byName.values()];
    }
    // The import's grouping (0.11.0): the parts findFunctions makes of every automation, script and Node-RED flow,
    // with the functions already on the board and your categories, and the offers to merge parts into one function
    // (two parts tied, or a category several parts are filed under). Nothing is merged until the person says so.
    // opt.nodered: Node-RED groups (nrGroups), when the board reads Node-RED.
    _cluster(roles, cats, opt = {}) {
      const catOf = new Map();
      cats.forEach((c) => c.members.forEach((id) => catOf.set(id, String(c.name).toLowerCase())));
      const all = new Map(roles), nrOf = new Map();
      (opt.nodered || []).forEach((g) => {
        const id = 'nr:' + g.id, m = new Map(), put = (ref, role) => (m.get(ref) || m.set(ref, new Set()).get(ref)).add(role);
        g.trig.forEach((x) => put(x, 'trigger')); g.read.forEach((x) => put(x, 'condition')); g.change.forEach((x) => put(x, 'action')); g.calls.forEach((x) => put(x, 'call'));
        all.set(id, m); nrOf.set(id, g);
      });
      const kind = (id) => {
        if (nrOf.has(id)) return 'nodered';
        const sc = this._scopeOf(id);
        return sc === 'helpers' ? 'helper' : sc || (id.startsWith('scene.') ? 'scene' : null);
      };
      const { parts, ties } = findFunctions(all, {
        kind, name: (id) => (nrOf.has(id) ? nrOf.get(id).tabLabel : this._nameOf(id)), cat: (id) => catOf.get(id) || '',
        tab: (id) => (nrOf.get(id) || {}).tabLabel || '', source: (ref) => this._sourceOf(ref),
      });
      const fset = new Set(this._data.functions);
      const fnOf = (id) => { const e = this._entMap.get(id); return ((e && e.labels) || []).filter((l) => fset.has(l)); };
      // 1. a part that's mostly a function already is that function (with the rest of it); parts of one function are one
      const out = [], byFn = new Map(), at = new Map();
      parts.forEach((ids, pi) => {
        const own = ids.filter((id) => !nrOf.has(id)), nr = ids.filter((id) => nrOf.has(id)).map((id) => nrOf.get(id));
        const tally = new Map();
        own.forEach((id) => fnOf(id).forEach((l) => tally.set(l, (tally.get(l) || 0) + 1)));
        let best = null, bn = 0;
        tally.forEach((n, l) => { if (n > bn) { bn = n; best = l; } });
        if (best && bn >= own.length / 2) {
          if (!byFn.has(best)) { byFn.set(best, out.length); out.push({ ids: new Set(), fn: best, source: 'function', nr: [] }); }
          const o = out[byFn.get(best)];
          own.forEach((id) => o.ids.add(id)); o.nr.push(...nr); at.set(pi, byFn.get(best));
        } else { at.set(pi, out.length); out.push({ ids: new Set(own), source: nr.length ? 'nodered' : 'wiring', nr }); }
      });
      byFn.forEach((oi, l) => this._ents.forEach((e) => { if ((e.labels || []).includes(l)) out[oi].ids.add(e.entity_id); }));
      // 2. categories: a part filed under one keeps it; one category holding a single part brings the rest of what's
      //    filed there into it, as before; a category over several parts is an offer to merge them (what's filed
      //    there and in no part is a part of its own); a category over none is a part of its own
      const offers = [];
      const catC = cats.filter((c) => c.members.size >= 2 && [...c.members].some((id) => id.startsWith('automation.') || id.startsWith('script.')));
      const inC = new Map();
      out.forEach((o, oi) => {
        if (o.fn) return;
        let bi = -1, bo = 0;
        catC.forEach((c, ci) => { let ov = 0; o.ids.forEach((id) => { if (c.members.has(id)) ov++; }); if (ov > bo) { bo = ov; bi = ci; } });
        if (bi >= 0 && (bo >= o.ids.size / 2 || bo >= catC[bi].members.size / 2)) inC.set(oi, bi);
      });
      const used = new Set(out.flatMap((o) => [...o.ids]));
      catC.forEach((c, ci) => {
        const ps = [...inC.entries()].filter(([, x]) => x === ci).map(([oi]) => oi);
        const rest = [...c.members].filter((id) => !used.has(id) && !fnOf(id).length);
        if (ps.length === 1) {
          const o = out[ps[0]];
          rest.forEach((id) => o.ids.add(id));
          Object.assign(o, { name: c.name, cat: c.name, icon: c.icon, source: 'both' });
          return;
        }
        const mine = ps.slice();
        if (rest.length >= 2 && rest.some((id) => id.startsWith('automation.') || id.startsWith('script.'))) {
          mine.push(out.length);
          out.push({ ids: new Set(rest), source: 'category', name: c.name, cat: c.name, icon: c.icon, nr: [] });
        }
        mine.forEach((oi) => { out[oi].cat = out[oi].cat || c.name; });
        if (mine.length >= 2) offers.push({ parts: mine.sort((x, y) => x - y), why: 'category', byPart: null, byName: '', viaName: c.name });
      });
      // 3. the ties between parts, except between two functions already made
      const nm = (id) => (!id ? '' : nrOf.has(id) ? T('node_red_named', { name: nrOf.get(id).name }) : this._nameOf(id));
      const devName = (id) => { const e = this._entMap.get(id), d = e && this._devMap.get(e.device_id); return d ? d.name_by_user || d.name || nm(id) : nm(id); };
      ties.forEach((t) => {
        const a = at.get(t.a), b = at.get(t.b);
        if (a === b || (out[a].fn && out[b].fn)) return;
        const byPart = t.by == null ? null : parts[t.a].includes(t.by) ? a : b;
        offers.push({ parts: [a, b].sort((x, y) => x - y), why: t.why, byPart, byName: nm(t.by), viaName: t.why === 'device' ? devName(t.via) : nm(t.via) });
      });
      return { parts: out, offers };
    }
    // what a trigger on ref starts from, for the import (findFunctions): a device's buttons (its event entities, its
    // MQTT topic), an actuator's own state (a light, a switch), or the device; nothing for what everything listens to
    // (people, phones, zones, the sun, speakers) or for helpers (they link pieces their own way)
    _sourceOf(ref) {
      const mq = /^mqtt:([^/]+)\/([^/]+)/.exec(ref);
      if (mq) { const d = this._devs.find((x) => (x.name_by_user || x.name) === mq[2]); return 'buttons:' + (d ? d.id : mq[1] + '/' + mq[2]); }
      if (ref.includes(':') || !ref.includes('.')) return null;
      const dom = ref.split('.')[0], e = this._entMap.get(ref);
      if (/^(person|device_tracker|zone|sun|weather|media_player|tts|notify|calendar|scene|automation|script|conversation|stt|wake_word|assist_satellite)$/.test(dom)) return null;
      if (!e || !e.device_id || e.platform === 'mobile_app' || this._scopeOf(ref) === 'helpers') return null;
      if (dom === 'event') return 'buttons:' + e.device_id;
      return /^(light|switch|fan|siren|valve)$/.test(dom) ? ref : 'dev:' + e.device_id;
    }
    // one row of the import from its pieces: its name, the function it already is (if any), what's missing from that
    // function, what it overlaps; o: { fn, name, cat, icon, source }; names: the names taken so far (lower case)
    _candOf(ids, o, names) {
      const fset = new Set(this._data.functions);
      const fnOf = (id) => { const e = this._entMap.get(id); return ((e && e.labels) || []).filter((l) => fset.has(l)); };
      const rank = (id) => { const t = this._scopeOf(id); return t === 'automation' ? 0 : t === 'script' ? 1 : t === 'helpers' ? 2 : 3; };
      const can = (id) => this._canLabel(id);
      const members = [...ids].filter((id) => this._hass.states[id] || this._entMap.has(id)).sort((x, y) => rank(x) - rank(y) || x.localeCompare(y));
      const tally = new Map();
      members.forEach((id) => fnOf(id).forEach((l) => tally.set(l, (tally.get(l) || 0) + 1)));
      let fn = o.fn || null;
      if (!fn) tally.forEach((n, l) => { if (!fn && n >= members.length * 0.8) fn = l; });
      if (!fn && o.name) this._data.functions.forEach((l) => { if (!fn && this._fnName(l).toLowerCase() === o.name.toLowerCase()) fn = l; });
      const missing = fn ? members.filter((id) => can(id) && !fnOf(id).includes(fn)) : [];
      let name;
      if (fn) name = this._fnName(fn);
      else {
        name = o.name || this._suggestName(members);
        const base = name;
        for (let k = 2; names.has(name.toLowerCase()); k++) name = base + ' ' + k;
        names.add(name.toLowerCase());
      }
      const lab = fn ? this._labelMap.get(fn) : null;
      return {
        name, cat: o.cat || null, fn, missing, members, keep: new Set(members.filter(can)), source: fn && o.source === 'function' ? 'function' : o.source,
        icon: (lab && lab.icon) || o.icon || this._pickIcon(members),
        overlap: fn ? [] : [...tally.entries()].map(([l, n]) => ({ l, n })).sort((x, y) => y.n - x.n),
      };
    }
    _suggestName(members) {
      const STOP = new Set(['the', 'a', 'an', 'of', 'on', 'off', 'to', 'and', 'for', 'in', 'at', 'by', 'with', 'is', 'when', 'if', 'then',
        'set', 'turn', 'new', 'auto', 'automation', 'script', 'input', 'boolean', 'number', 'text', 'select', 'button', 'counter', 'timer',
        'sensor', 'binary', 'switch', 'notify', 'notification', 'run', 'do', 'my']);
      const ACR = new Set(['led', 'ups', 'hvac', 'tv', 'ac', 'pc', 'ha', 'mqtt', 'ir', 'rf', 'ev', 'pv', 'dns', 'vpn', 'wan', 'lan', 'usb', 'nas', 'erv', 'co2', 'voc', 'ai']);
      // 1. the user's own system name: "Garage: left open", "Garage - close", "[Garage] lights"
      const fname = (id) => { const e = this._entMap.get(id), st = this._hass.states[id]; return ((e && e.name) || (st && st.attributes.friendly_name) || '').trim(); };
      const logic = members.filter((id) => /^(automation|script)\./.test(id)).map(fname).filter(Boolean);
      const pre = new Map();
      logic.forEach((n) => {
        const m = n.match(/^\[([^\]]{2,40})\]/) || n.match(/^(.{2,40}?)\s*(?::|\s[-\u2013\u2014|]\s)/);
        if (!m || !/[a-z]{2}/i.test(m[1])) return;
        const k = m[1].trim().toLowerCase(), p = pre.get(k) || { name: m[1].trim(), n: 0 };
        p.n++; pre.set(k, p);
      });
      const best = [...pre.values()].sort((a, b) => b.n - a.n)[0];
      if (best && best.n >= 2 && best.n >= logic.length / 2) return best.name;
      // 2. leading words every automation and script name shares: "Morning lights...", "Morning briefing"
      if (logic.length >= 2) {
        const words = logic.map((n) => n.replace(/[:|\[\]\u2013\u2014]|\s-\s/g, ' ').split(/\s+/).filter(Boolean));
        let k = 0;
        while (k < 4 && words.every((w) => w[k] && w[k].toLowerCase() === words[0][k].toLowerCase())) k++;
        const lead = words[0].slice(0, k).join(' ').replace(/[,.;]+$/, '');
        if (k && /[a-z]{3}/i.test(lead) && !STOP.has(lead.toLowerCase())) return lead;
      }
      // 3. words the entity ids share
      const counts = new Map(), first = new Map();
      members.forEach((id, idx) => {
        const obj = id.split('.')[1] || id;
        new Set(obj.split('_').filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t))).forEach((t) => {
          counts.set(t, (counts.get(t) || 0) + 1);
          if (!first.has(t)) first.set(t, idx * 1000 + obj.indexOf(t));
        });
      });
      const need = Math.max(2, Math.ceil(members.length * 0.34));
      const top = [...counts.entries()].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
      if (top.length) {
        const ref = members.find((id) => top.every((t) => id.includes(t)));
        top.sort((a, b) => (ref ? ref.indexOf(a) - ref.indexOf(b) : first.get(a) - first.get(b)));
        return top.map((t) => (ACR.has(t) ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1))).join(' ');
      }
      const lead = members.find((id) => this._scopeOf(id) === 'helpers') || members[0];
      const st = this._hass.states[lead];
      return (st && st.attributes.friendly_name) || lead;
    }
    // Create (or reuse) the label, file under categories, label every piece that can take a label, and put the
    // function on the board even when some pieces are skipped. Returns { label, done, skipped }.
    // (0.37.1b6, one undo path) one change set: the label and categories made, each piece labelled and filed, all
    // through the Recorder, so Undo takes back each write (checked first: a piece given the label or filed under the
    // category elsewhere since stops it), and Redo makes them again (the pieces follow the label's and categories' new
    // ids). The board's own data (the function on the list, its layout) goes with the step. Before, Undo and Redo were
    // written here: failures quieted, the label counted, Redo running the whole import again
    async _importGroup(name, icon, color, ids, withCats, catName) {
      const rec = this._rec(), had = this._labels.find((l) => String(l.name).toLowerCase() === name.toLowerCase());
      const done = [], skipped = [];
      let lid = had ? had.label_id : null, cats = null, wasOn = false, layout = null;
      // the board's own data under the label's id as it is now (made again by Redo: another)
      const put = () => {
        const id = rec.idOf(lid);
        if (layout && !this._data.layouts[id]) this._data.layouts[id] = layout;
        if (cats) { const L = this._layout(id); L.categories = Object.fromEntries(Object.entries(cats).map(([sc, c]) => [sc, rec.idOf(c)])); }
        if (!this._data.functions.includes(id)) this._data.functions.push(id);
        this._save();
      };
      const off = () => {
        const id = rec.idOf(lid);
        if (!wasOn) this._takeOff(id);
        if (!had) { layout = this._data.layouts[id] || null; delete this._data.layouts[id]; }
        this._save();
      };
      try {
        if (!had) {
          const msg = { name, icon: icon || 'mdi:puzzle-outline' };
          if (color) msg.color = color;
          const label = await rec.registry('label', 'create', msg);
          this._labels.push(label); this._labelMap.set(label.label_id, label);
          lid = label.label_id;
        }
        wasOn = this._data.functions.includes(lid);
        const L = this._layout(lid);
        if (withCats && !L.categories) {
          const scopes = [...new Set(ids.map((id) => this._scopeOf(id)).filter(Boolean))];
          cats = await this._categories(catName || name, icon || 'mdi:puzzle-outline', scopes, rec);
        }
        put();
        for (const id of ids) {
          try { await this._label(id, lid, true, withCats, rec); done.push(id); }
          catch (e) { if (e && e.code === 'no_snapshot') throw e; skipped.push({ id, why: this._noLabelWhy(id, e) }); }
        }
      } finally {
        if (lid) {
          // (a label already there, and nothing to label: putting it on the board is the step)
          if (!rec.steps.length && !wasOn) rec.note({ undo: async () => {}, redo: async () => {}, check: async () => true });
          this._keep(rec, {
            label: { get: () => rec.idOf(lid) }, text: T('import', { name }),
            onUndo: async () => { off(); await this._loadRegistries(); },
            onRedo: async () => { put(); if (!this._data.ui.current) this._data.ui.current = rec.idOf(lid); await this._loadRegistries(); },
          });
        }
      }
      return { label: lid, done, skipped };
    }
    _noLabelWhy(id, e) {
      if (!this._canLabel(id)) return T('no_unique_id_add_id');
      return (e && (e.message || e.code)) || T('could_not_be_labelled');
    }

}
