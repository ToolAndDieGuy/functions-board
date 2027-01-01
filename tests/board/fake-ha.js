// A fake Home Assistant for the board tests (layer 3, tests/board/): the board runs in a real browser page, and its
// hass object talks to this, in the test's own Node process, through a Playwright binding. It starts from what the
// real test Home Assistant answered (tests/board/garage.json, recorded by capture.js) and keeps the state a test
// changes: states, registries, automation and script configs, the board's store, versions, user data. Every call
// the board makes is recorded (fake.calls), and one the fake doesn't know is an error the tests look for
// (fake.unknown). The contract test on the real Home Assistant (tests/e2e/contract.test.js) keeps it honest.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { TPL_CATALOG, TPL_HA_VERSION } = require('../lib/board-lib');
const { reads, Reads } = require('./fake-reads');
const { playOn } = require('../lib/bench');
const boarddata = require('../lib/boarddata');
const TPL_CORPUS = require('../tpl/corpus.json');
const TPL_PARSE = require('../tpl/parsed.json');
// the corpus's templates and the blocks' presets as compiled (block_*), by their text
const TPL_PARSED = new Map(Object.entries(TPL_PARSE).map(([k, p]) => [p.source, p]));
void TPL_CORPUS;

const FRONTEND_DIR = path.join(__dirname, '..', '..', 'custom_components', 'functions_board', 'frontend');
const BOARD = path.join(FRONTEND_DIR, 'functions-board.js');
const SNAP = path.join(__dirname, 'garage.json');
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'unnamed';
class HAError extends Error { constructor(code, message) { super(message); this.code = code; } }
// a device trigger as a key: its settings, keys sorted (as tests/board/capture.js records capabilities)
const trigKey = (t) => JSON.stringify(t, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));

// the fields of a template helper's options form (below, the tplopt_ flows)
const TPL_OPT_FIELDS = new Set(['state', 'unit_of_measurement', 'device_class', 'state_class', 'device_id', 'additional_options']);

// (0.36.9) the integration's version functions_board/get gives: the board's own unless a test says otherwise (intVersion)
const { VERSION: BOARD_VERSION, ANSWERS, canon, textMark } = require('../lib/board-lib');

let SNAPSHOT = null;
const snapshot = () => (SNAPSHOT || (SNAPSHOT = JSON.parse(fs.readFileSync(SNAP, 'utf8'))));

const BLUEPRINTS = {
  'homeassistant/motion_light.yaml': { metadata: {
    name: 'Motion-activated Light', description: 'Turn on a light when motion is detected.', domain: 'automation',
    source_url: 'https://github.com/home-assistant/core/blob/dev/homeassistant/components/automation/blueprints/motion_light.yaml', author: 'Home Assistant',
    input: {
      motion_entity: { name: 'Motion Sensor', selector: { entity: { filter: [{ device_class: 'occupancy', domain: 'binary_sensor' }, { device_class: 'motion', domain: 'binary_sensor' }] } } },
      light_target: { name: 'Light', selector: { target: { entity: [{ domain: 'light' }] } } },
      no_motion_wait: { name: 'Wait time', description: 'Time to leave the light on after last motion is detected.', default: 120, selector: { number: { min: 0, max: 3600, unit_of_measurement: 'seconds' } } },
    },
  } },
};

// what custom_components/functions_board/joined.py makes of the page's files, once a process
let joinedOnce = null;
function joinedPage() {
  if (joinedOnce) return joinedOnce;
  const py = 'import json, pathlib, sys\nsys.path.insert(0, sys.argv[1])\nimport joined\nroot = pathlib.Path(sys.argv[1]) / "frontend"\nfiles = {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*.js")}\nprint(json.dumps({k: v.decode() for k, v in joined.joined(files).items() if k.endswith(".js")}))';
  joinedOnce = JSON.parse(require('child_process').execFileSync('python3', ['-B', '-c', py, path.dirname(FRONTEND_DIR)], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  return joinedOnce;
}
class FakeHA {
  // opts: { admin: true, store: {data, revs} }
  constructor(opts = {}) {
    const s = snapshot();
    this.states = new Map(clone(s.states).map((x) => [x.entity_id, x]));
    // (what was recorded is a day old, whatever day it is: thirty days after the recording every automation of the home
    // counted as one that never ran in a month, and the toolbar had one more thing on it)
    const recorded = Math.max(...s.entities.map((x) => x.created_at || 0)), later = Date.now() / 1000 - 86400 - recorded;
    this.entities = new Map(clone(s.entities).map((x) => [x.entity_id, Object.assign(x, x.created_at ? { created_at: x.created_at + later } : {}, x.modified_at ? { modified_at: x.modified_at + later } : {})]));
    this.devices = clone(s.devices);
    this.areas = clone(s.areas);
    this.floors = clone(s.floors);
    this.labels = clone(s.labels);
    this.categories = clone(s.categories);
    this.services = clone(s.services);
    this.config = clone(s.config);
    this.panel = clone(s.panel);
    this.theme = s.theme || { dark: {}, light: {} };
    this.manifests = clone(s.manifests);
    this.users = clone(s.users);
    this.autos = clone(s.autos);
    this.scripts = clone(s.scripts);
    this.autoByEntity = clone(s.autoByEntity);
    this.entries = clone(s.entries);
    this.store = { data: clone((opts.store && opts.store.data) || {}), revs: clone((opts.store && opts.store.revs) || {}) };
    this.versions = {};
    this._reads = new Reads(this);
    this.checks = {};
    this.nodered = null;
    this.sources = {};  // what a derived helper reads (functions_board/sources), as a test sets it: id → { entities }
    this.devTrig = clone(s.devTrig || {});
    this.zwave = clone(s.zwave || {});  // each Z-Wave device's values (functions_board/zwave_values, 0.13.0)  // each device's own triggers (0.13.0): { list, caps, mqtt }, as recorded or a test sets them
    // the recorder's history (history/history_during_period), as a test sets it: id → compressed rows, or a function
    // (from ms, to ms, ids) → that; an entity without any is its state now, at the start (nothing changed)
    this.history = {};
    this.helperEntries = [];  // helpers set up as config entries (config_entries/get by domain), as a test sets them
    this.userData = {};
    this.admin = opts.admin !== false;
    this.calls = [];
    this.unknown = [];
    this.pages = new Set();
    this.subs = new Map();  // key `${pageId}:${sid}` → { page, sid, msg }
    this.pageIds = new WeakMap();
    this.nextPage = 0;
    this.shift = 0;  // ms: the fake's clock is the pages' clock, set by open(..., { clock })
    // jitter (FB_JITTER=<seed>, through fixtures.js): every answer comes 0–JITTER_MS later, and every message to a
    // page (an event, a store change, a new hass) waits its turn in that page's queue for 0–JITTER_MS, so an event
    // can reach the board before or after the answer it goes with, as on a busy Home Assistant. Messages to one
    // page keep their order, as one websocket keeps them; answers to different calls don't. Seeded, so a failure
    // can be run again exactly (the seed is FB_JITTER and the test's name).
    const seed = opts.jitter != null ? opts.jitter : FakeHA.defaults.jitter;
    this.jitter = seed == null || seed === '' ? null : rng(String(seed));
    this.queues = new WeakMap();  // page → { last: when its last message is due, tail: that message's delivery }
    this.pending = 0;             // messages queued and not yet delivered
  }
  _lag() { return this.jitter ? new Promise((r) => setTimeout(r, Math.floor(this.jitter() * JITTER_MS))) : null; }
  // to one page, in order: at once without jitter; with it, each message is due 0–JITTER_MS from now, but never
  // before the one sent ahead of it (so messages don't pile up behind each other, and keep their order)
  _toPage(page, fn) {
    if (!this.jitter) return fn().catch(() => {});
    this.pending++;
    const q = this.queues.get(page) || { last: 0, tail: Promise.resolve() };
    const at = Math.max(q.last, Date.now() + Math.floor(this.jitter() * JITTER_MS));
    q.last = at;
    q.tail = q.tail.then(() => new Promise((r) => setTimeout(r, Math.max(0, at - Date.now())))).then(fn).catch(() => {}).finally(() => { this.pending--; });
    this.queues.set(page, q);
    return Promise.resolve();
  }
  _now() { return Date.now() + this.shift; }
  // a version put into the store as a test wrote it (a snapshot of its own making, as a board saved one before
  // 0.38.0, or as the integration keeps one now): what the integration's store would hold. → its row
  seedVersion(label, o = {}) {
    const snap = clone(o.snapshot || { members: [], items: {} }), fmt = o.fmt || snap.fmt || 1, prints = this._reads.prints(snap);
    const v = { id: o.id || crypto.randomBytes(16).toString('hex'), name: o.name || 'Version', desc: o.desc || '', at: o.at != null ? o.at : this._now(), by: o.by || this.owner().name, size: Buffer.byteLength(JSON.stringify(snap)),
      auto: !!o.auto, print: o.print != null ? o.print : prints[fmt >= 2 ? 2 : 1], fmt, n: o.n != null ? o.n : null, before: o.before != null ? o.before : null, snapshot: snap };
    (this.versions[label] = this.versions[label] || []).push(v);
    if (o.active) (this.vactive = this.vactive || {})[label] = { id: v.id, print: v.print };
    const row = clone(v); delete row.snapshot;
    return row;
  }
  _iso() { return new Date(this._now()).toISOString(); }
  // (0.39.0b11) a day of the home's, so many back (2026-12-28), in the home's own zone, as the integration names one. The machine a test
  // runs on has a zone of its own: on GitHub it was tomorrow already from midnight in Greenwich until midnight in the home
  day(back = 0) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: this.config.time_zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(this._now()).map((x) => [x.type, x.value]));
    return new Date(Date.UTC(+p.year, p.month - 1, p.day - back)).toISOString().slice(0, 10);
  }

  // (0.39.0b16) so many hours into one of the home's days, in seconds, by the home's own clock: its zone's offset then, never one written out.
  // Six tests had New York's winter one written, and would have been an hour out from March
  hourOf(back, h) {
    const wall = Date.parse(this.day(back) + 'T00:00:00Z') + h * 3600e3;
    const off = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: this.config.time_zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000; };
    return (wall - off(wall - off(wall))) / 1000;
  }

  /* ---------- what the board sees ---------- */
  owner() { const u = this.users.find((x) => x.is_owner) || this.users[0] || { id: 'u1', name: 'Test Owner' }; return { id: u.id, name: u.name, is_admin: this.admin, is_owner: this.admin, credentials: [], mfa_modules: [] }; }
  view(dark) {
    return { states: Object.fromEntries(this.states), user: this.owner(), dark: !!dark, config: this.config, services: this.services, panel: this.panel, theme: dark ? this.theme.dark : this.theme.light };
  }

  // Open the board in a new browser context. opts: { light, viewport, clock (a Date or ISO time to install the
  // page clock at), route ('/functions' path), reducedMotion, init (a script run in the page before anything
  // else, as a test's own instruments) }. Returns { ctx, page }.
  // a file of the page's: as it is on the disk (tests/core/core.js: as Home Assistant sends it)
  // the page's files: as they are on the disk, a module each; with FB_JOINED=1 the page and its worker as the integration sends them,
  // one file each (0.39.0b11, W02: the whole layer runs that way every week, so what either does the other does)
  _file(rel, full) { return (process.env.FB_JOINED && joinedPage()[rel]) || fs.readFileSync(full, 'utf8'); }
  async open(browser, opts = {}) {
    const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1400, height: 860 }, colorScheme: opts.light ? 'light' : 'dark', reducedMotion: opts.reducedMotion || 'no-preference' });
    const page = await ctx.newPage();
    // what a test has saved with a function before it begins: its checks (list; its rules stay unless they are in it), or its
    // rules. Asked for as the board asks for any change, without an undo step
    await page.addInitScript(() => {
      const put = async (b, label, want) => {
        const all = b._checksAll(label), parts = all.filter((c) => !want.some((w) => w.id === c.id)).map((c) => ({ op: 'check', label, id: c.id, to: null })).concat(want.map((c, at) => ({ op: 'check', label, id: c.id, to: c, at })));
        const r = await b._sync.change(b._data, parts);
        if (!r.done) throw new Error('not saved: ' + JSON.stringify(r));
        b._boardMoved([label]);
      };
      window.fbSeed = (b, label, list) => put(b, label, list.concat(list.some((c) => c.id === 'fn-rules') ? [] : b._checksAll(label).filter((c) => c.id === 'fn-rules')));
      window.fbRules = (b, label, rules) => put(b, label, b._checksOf(label).concat(rules.length ? [{ id: 'fn-rules', name: 'Rules', at: 1, start: {}, items: [], steps: [{ op: 'next' }], answers: [], expect: rules }] : []));
    });
    const id = ++this.nextPage;
    this.pageIds.set(page, id);
    this.pages.add(page);
    page.fake = this;
    page.logs = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.logs.push('console: ' + m.text()); });
    page.on('pageerror', (e) => page.logs.push('pageerror: ' + e.message));
    // a call the board reports as failed (its link warns of each) is an error too, unless the test expects that call
    // to fail (page.allowFail, as in tests/e2e/lib.js, where a failed answer on the websocket is one)
    page.on('console', (m) => {
      const x = m.type() === 'warning' && /^Functions Board: (\w+) (.+?) failed \((.*?)\)/.exec(m.text());
      if (x && !(page.allowFail || []).some((re) => re.test(x[1] === 'api' ? x[2].replace(/^[A-Z]+ /, '') : x[2]))) page.logs.push('reported: ' + m.text().slice(0, 300));
    });
    page.on('close', () => { this.pages.delete(page); for (const [k, v] of this.subs) if (v.page === page) this.subs.delete(k); });
    // nothing reaches a network: the page is served from here, and any other request (an editor's iframe, an
    // icon) gets an empty answer
    await ctx.route('**/*', async (r) => {
      const url = r.request().url();
      if (url.startsWith('http://fake.ha/functions')) return r.fulfill({ contentType: 'text/html', body: this._html(opts) });
      if (url.startsWith('http://fake.ha/fb/')) {
        const rel = url.slice('http://fake.ha/fb/'.length).split('?')[0];
        const full = path.resolve(FRONTEND_DIR, rel);
        if (full.startsWith(FRONTEND_DIR + path.sep) && full.endsWith('.js') && fs.existsSync(full)) {
          return r.fulfill({ contentType: 'text/javascript', body: await this._file(rel, full) });
        }
      }
      return r.fulfill({ status: 204, body: '' });
    });
    this.dark = this.dark || new WeakMap();
    this.dark.set(page, !opts.light);
    await page.exposeBinding('__fbHA', async (src, req) => {
      let r;
      try { r = { ok: true, result: await this._handle(page, req) }; } catch (e) { r = { ok: false, error: { code: e.code || 'unknown_error', message: e.message } }; }
      if (this.jitter && req.kind !== 'view') await this._lag();
      return r;
    });
    // the page's clock starts at that time and runs on; the fake's own times (state changes, events) keep to it
    if (opts.clock) { await page.clock.install({ time: opts.clock }); this.shift = new Date(opts.clock).getTime() - Date.now(); }
    // the sandbox's controls all at once, as the tests reach each row (a person's default is one thing at a time:
    // sbxOne asks for that)
    if (!opts.sbxOne) await page.addInitScript(() => { window.__fbSbxAll = true; });
    if (opts.init) await page.addInitScript(opts.init);
    await page.addInitScript(PAGE_SIDE);
    await page.goto('http://fake.ha/functions' + (opts.route || ''));
    await page.waitForFunction(() => window.__fbReady === true, null, { timeout: 15000 });
    // and the board has read its data (answers can come late under jitter: a test starts from a board that's up, as a
    // person does; one not an admin's reads none)
    if (!opts.noWait && this.admin !== false) await page.waitForFunction(() => { const b = document.querySelector('functions-board'); return !!(b && b._data && !b._booting); }, null, { timeout: 30000 });
    return { ctx, page };
  }
  _html() { return '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><home-assistant></home-assistant></body></html>'; }

  // a new hass on every open page, as Home Assistant hands its frontend a new object on every change
  async push() { const v = this.view(), x = { states: v.states, config: v.config, services: v.services }; await Promise.all([...this.pages].map((p) => this._toPage(p, () => p.evaluate((y) => window.__fbPush && window.__fbPush(y), x)))); }
  async _deliver(filter, payload) {
    const jobs = [];
    for (const v of this.subs.values()) if (filter(v.msg)) jobs.push(this._toPage(v.page, () => v.page.evaluate(([sid, m]) => window.__fbDeliver(sid, m), [v.sid, payload])));
    await Promise.all(jobs);
  }
  async emit(eventType, data) {
    const ev = { event_type: eventType, data: data || {}, origin: 'LOCAL', time_fired: this._iso(), context: { id: crypto.randomBytes(13).toString('hex'), parent_id: null, user_id: null } };
    await this._deliver((m) => m.type === 'subscribe_events' && (!m.event_type || m.event_type === eventType), ev);
    // a trigger watched with subscribe_trigger (the board's script reload watch, Watch triggers)
    await this._deliver((m) => m.type === 'subscribe_trigger' && m.trigger && m.trigger.trigger === 'event' && m.trigger.event_type === eventType
      && Object.entries(m.trigger.event_data || {}).every(([k, v]) => (data || {})[k] === v), { variables: { trigger: { platform: 'event', event: ev } } });
  }
  // an entity made `days` ago, as the registry says it (0.16.2: the quiet list counts an automation that never ran only once
  // it's been there the whole window), and the registry's event that it changed
  async age(entityId, days) {
    const e = this.entities.get(entityId);
    if (!e) throw new Error('fake.age: no entity ' + entityId);
    e.created_at = Date.now() / 1000 - days * 86400;
    await this.emit('entity_registry_updated', { action: 'update', entity_id: entityId, changes: { created_at: e.created_at } });
  }
  // as the integration does (__init__.py notify): to functions_board/subscribe only, no event on the bus
  // (0.38.0rc11) a function paused, as the integration says it is: who holds it, and what waits for Resume (null: no more)
  async paused(label, p) { this.pauses = { ...this.pauses }; if (p) this.pauses[label] = { paused: true, holds: ['@person'], held_by: ['a person'], waiting: [], pending: [], members: [], ...p }; else delete this.pauses[label]; await this.notifyStore({ what: 'pause' }); }
  // the board's own data changed in parts, as the integration's boarddata.change does: { dry, force, client } → its answer
  async boardChange(parts, o = {}) {
    const f = this, st = {
      get functions() { return (f.store.data || {}).functions || []; }, set functions(v) { f.store.data = Object.assign({}, f.store.data, { functions: v }); },
      get layouts() { const l = (f.store.data || {}).layouts; return l && typeof l === 'object' ? l : {}; }, set layouts(v) { f.store.data = Object.assign({}, f.store.data, { layouts: v }); },
      get revs() { return f.store.revs || {}; }, set revs(v) { f.store.revs = v; }, get fnRev() { return f.fnRev || 0; }, set fnRev(v) { f.fnRev = v; },
      get checks() { return f.checks; }, set checks(v) { f.checks = v; }, get checkRevs() { return f.checkRevs || {}; }, set checkRevs(v) { f.checkRevs = v; },
    };
    const r = boarddata.change(st, parts, { dry: !!o.dry, force: !!o.force, client: o.client || '' });
    for (const t of r.told || []) await this.notifyStore(t);
    return clone(r);
  }
  // (0.39.0b11) each thing a check's run is given, as it is now: its mark, as the integration makes it (reader.given_now); a scene's and
  // a helper's rule are taken for what they were (a test that changes one says so: fake.givenNow = { name: mark })
  _givenNow(name, was) {
    if (this.givenNow && name in this.givenNow) return this.givenNow[name];
    if (name === 'zone') return textMark(canon([...['time_zone', 'latitude', 'longitude', 'elevation'].map((k) => this.config[k]), this.config.unit_system.temperature]));
    if (name === 'registry') return this.home().mark;
    if (name.startsWith('on:')) return textMark(canon((this.states.get(name.slice(3)) || {}).state !== 'off'));
    if (name.startsWith('reg:')) { const e = [...this.entities.values()].find((x) => x.id === name.slice(4)); return e ? textMark(canon(e.entity_id)) : null; }
    if (name.startsWith('dp:')) return null;  // (no sensor here says how many places it is shown to)
    const [dom, oid] = name.split('.'), st = this.states.get(name);
    const cfg = dom === 'automation' ? this.autoByEntity[name] || (st && this.autos[st.attributes.id]) : dom === 'script' ? this.scripts[oid] || (this.scriptByEntity && this.scriptByEntity[name]) : undefined;
    return cfg === undefined && !/^(automation|script)$/.test(dom) ? was : cfg && st ? textMark(canon(cfg)) : null;
  }
  // the home as the integration puts it together for the sandbox (bench/home_of.py)
  home() {
    const at = (x) => Date.parse(x) / 1000, reg = { areas: this.areas, floors: this.floors, labels: this.labels, devices: this.devices, entities: [...this.entities.values()] };
    return {
      config: Object.assign({}, this.config, { unit_system: this.config.unit_system.temperature === '°F' ? 'us_customary' : 'metric' }),
      states: Object.fromEntries([...this.states].map(([id, s]) => [id, { state: s.state, attributes: s.attributes, last_changed: at(s.last_changed), last_reported: at(s.last_reported || s.last_updated), last_updated: at(s.last_updated), context: s.context || {} }])),
      reg, mark: textMark(canon(reg)), services: Object.fromEntries(Object.entries(this.services).map(([d, all]) => [d, Object.keys(all).sort()])),
    };
  }
  // what the integration looks up of what led up to how a thing is, or was as a recorded stretch began (host.py: Lead). A test sets fake.led ({ entity:
  // that }), and has all there is. Else, of one from the recorder: that it had been so since its first row there, with nothing under way
  _ledTo(id, s) {
    if (this.led) return this.led[id];
    const row = s.recorded && (this._historyOf || {})[id], at = row && row[0] && row[0].lu;
    return s.recorded ? Object.assign(at ? { last_changed: at, last_updated: at, last_reported: at } : {}, { whose: 0, was: [], unkept: [] }, /^(automation|script)\./.test(id) ? { ran: [] } : {}) : null;
  }
  // whether what a run was given is what there is now, the function's own pieces and the check's among it (checks.py: _same)
  _givenSame(label, check, given) {
    if (!given || !given.items) return null;
    const own = [...this.entities.values()].filter((e) => (e.labels || []).includes(label) && /^(automation|script)\./.test(e.entity_id)).map((e) => e.entity_id), named = ((check || {}).items || []).filter((k) => /^(automation|script)\./.test(k));
    return given.items === textMark(canon([...new Set([...own, ...named])].sort())) && Object.keys(given).every((k) => k === 'items' || this._givenNow(k, given[k]) === given[k]);
  }
  // the marks a board would name to change them (what another board has read)
  marksOf(label) { return boarddata.marksOf(this.checks[label]); }
  // (0.39.0b16) which look at how the checks stand an answer is of (checks.py: look)
  _look() { this.looks = (this.looks || 0) + 1; return ['fake', this.looks]; }
  _checkSaid(label) {
    const marks = boarddata.marksOf(this.checks[label]), of = (id) => (this.checks[label] || []).find((c) => c.id === id);
    return Object.fromEntries(Object.entries((this.checkResults || {})[label] || {}).filter(([id]) => marks[id]).map(([id, r]) => { const o = Object.assign({}, r, { current: r.of === marks[id] && r.rules === (marks['fn-rules'] || null) ? this._givenSame(label, of(id), r.given) : false, run: JSON.stringify([r.of, r.rules, Object.entries(r.given || {}).sort(), r.how]) }); delete o.given; return [id, o]; }));
  }
  async notifyStore(change) { await this._deliver((m) => m.type === 'functions_board/subscribe', change); }

  // Wait until the board has asked nothing for `quiet` ms (it has finished what the last change set off): the
  // fake's answer to "is the board done?" without guessing a wait. Gives up after `max` ms.
  async idle(quiet = 400, max = 10000) {
    const end = Date.now() + max;
    let n = this.calls.length, since = Date.now();
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 50));
      if (this.calls.length !== n || this.pending) { n = this.calls.length; since = Date.now(); } else if (Date.now() - since >= quiet) return true;
    }
    return false;
  }

  /* ---------- changes a test makes, as Home Assistant would show them ---------- */
  // lag (ms): the page hears of it that much later (as when Home Assistant's state event comes after its answer)
  async setState(id, state, attributes, lag) {
    const old = this.states.get(id), t = this._iso();
    const s = { entity_id: id, state: String(state), attributes: Object.assign({}, old ? old.attributes : {}, attributes || {}), last_changed: old && old.state === String(state) ? old.last_changed : t, last_reported: t, last_updated: t, context: { id: crypto.randomBytes(13).toString('hex'), parent_id: null, user_id: null } };
    this.states.set(id, s);
    const tell = async () => { await this.push(); await this.emit('state_changed', { entity_id: id, old_state: old || null, new_state: s }); };
    if (lag) setTimeout(() => tell().catch(() => {}), lag); else await tell();
  }
  // things as they have been for a while (secs): one just set has only just become so, and what waits for it to stay so is counting already
  async aged(secs, ...ids) { for (const id of ids) { const s = this.states.get(id); s.last_changed = s.last_updated = s.last_reported = new Date(Date.now() - secs * 1000).toISOString(); await this.push(); await this.emit('state_changed', { entity_id: id, old_state: s, new_state: s }); } }
  async removeState(id) { this.states.delete(id); await this.push(); }

  /* ---------- the board's calls ---------- */
  // what a new subscription gets straight away (after its result), as Home Assistant sends it
  _firstMessage(msg) {
    const s = snapshot();
    if (msg.type === 'trigger_platforms/subscribe') return s.triggerPlatforms || {};
    if (msg.type === 'condition_platforms/subscribe') return s.conditionPlatforms || {};
    if (msg.type === 'render_template') return { error: 'templates are rendered by the real Home Assistant (tests/e2e)', level: 'ERROR' };
    // (0.39.0b7) what the logbook has since the stream's start comes first, as Home Assistant's does
    if (msg.type === 'logbook/event_stream') {
      const from = Date.parse(msg.start_time) / 1000, ents = new Set(msg.entity_ids || []), rows = (this.logbook || []).filter((r) => r.when >= from && ents.has(r.entity_id)).sort((x, y) => x.when - y.when);
      return rows.length ? { events: clone(rows) } : undefined;
    }
    if (msg.type === 'template/start_preview') return { error: 'the template preview is the real Home Assistant\'s (tests/e2e)' };
    return undefined;
  }
  async _handle(page, req) {
    const { kind, m } = req;
    if (kind === 'sub') {
      const key = `${this.pageIds.get(page)}:${m.sid}`;
      this.subs.set(key, { page, sid: m.sid, msg: m.msg });
      this.calls.push({ kind: 'sub', type: m.msg.type, msg: m.msg });
      const r = await this._subscribed(m.msg), firstMsg = this._firstMessage(m.msg);
      if (firstMsg !== undefined) setTimeout(() => this._toPage(page, () => page.evaluate(([sid, x]) => window.__fbDeliver(sid, x), [m.sid, firstMsg])), 0);
      return r;
    }
    if (kind === 'view') return this.view(this.dark.get(page) !== false);
    if (kind === 'unsub') { this.subs.delete(`${this.pageIds.get(page)}:${m.sid}`); return null; }
    // (0.37.1) a test can make calls go wrong: faults = [{ on(kind, m): is this the call, how, times }]
    //   'refuse': Home Assistant says no (nothing is done; `code`, `message`)
    //   'lost': it is done, and no answer comes (the board hears its time limit)
    //   'dropped': it never arrives: not done, no answer
    //   'ignored': it answers as done, and nothing is done (a Home Assistant that took it and didn't keep it)
    // times: how many calls it applies to (all, when not given); faulted: what was hit, in order
    if (kind === 'ws' || kind === 'api' || kind === 'svc') {
      const f = (this.faults || []).find((x) => (x.times == null || x.times > 0) && x.on(kind, m));
      if (f) {
        if (f.times != null) f.times--;
        (this.faulted || (this.faulted = [])).push({ kind, how: f.how, what: kind === 'ws' ? m.type : kind === 'api' ? `${m.method} ${m.path}` : `${m.domain}.${m.service}` });
        if (f.how === 'refuse') throw new HAError(f.code || 'invalid_format', f.message || 'Home Assistant said no');
        if (f.how === 'ignored') { this.calls.push(kind === 'ws' ? { kind, type: m.type, msg: m } : kind === 'api' ? { kind, method: m.method, path: m.path, body: m.body } : { kind, domain: m.domain, service: m.service, data: m.data, target: m.target }); return kind === 'api' ? { result: 'ok' } : null; }
        if (f.how === 'lost') {
          this.calls.push(kind === 'ws' ? { kind, type: m.type, msg: m } : kind === 'api' ? { kind, method: m.method, path: m.path, body: m.body } : { kind, domain: m.domain, service: m.service, data: m.data, target: m.target });
          try { await (kind === 'ws' ? this.ws(m) : kind === 'api' ? this.api(m.method, m.path, m.body) : this.service(m.domain, m.service, m.data, m.target)); } catch (e) { /* what it answered is what's lost */ }
        }
        throw new HAError('timeout', 'no answer came');
      }
    }
    // (a test can hold the answer to one kind of call: gates = { '<type>': a promise }, as a slow Home Assistant would)
    if (kind === 'ws') { this.calls.push({ kind: 'ws', type: m.type, msg: m }); const g = this.gates && this.gates[m.type]; return g ? Promise.resolve(g).then(() => this.ws(m)) : this.ws(m); }
    if (kind === 'api') { this.calls.push({ kind: 'api', method: m.method, path: m.path, body: m.body }); return this.api(m.method, m.path, m.body); }
    if (kind === 'svc') { this.calls.push({ kind: 'svc', domain: m.domain, service: m.service, data: m.data, target: m.target }); return this.service(m.domain, m.service, m.data, m.target); }
    throw new HAError('unknown_command', 'fake: ' + kind);
  }
  _unknown(what) { this.unknown.push(what); throw new HAError('unknown_command', 'fake Home Assistant: unknown command ' + what); }
  // what the integration adds to a snapshot (the fake: the labels)
  // (a test can ask for the pieces' registry settings too, as the integration keeps them: snapEntities)
  _snapOwn() {
    const out = Object.fromEntries((this.labels || []).map((l) => ['label:' + l.label_id, { name: l.name, icon: l.icon || null, color: l.color || null, description: l.description || null }]));
    if (this.snapEntities) for (const e of this.entities.values()) {
      const dom = e.entity_id.split('.')[0], mine = ['automation', 'script', 'scene'].includes(dom) || /^(input_|timer$|counter$|schedule$)/.test(e.platform || '');
      if (!mine && !(e.labels || []).length && !Object.keys(e.categories || {}).length) continue;
      out['entity:' + e.entity_id] = { entity_id: e.entity_id, platform: e.platform, unique_id: e.unique_id, config_entry_id: e.config_entry_id || null, name: e.name || null, icon: e.icon || null, area_id: e.area_id || null, labels: (e.labels || []).slice().sort(), categories: Object.assign({}, e.categories || {}), disabled_by: e.disabled_by || null, hidden_by: e.hidden_by || null };
    }
    return out;
  }
  // (0.38.0) the home as the integration reads it for a snapshot: every config Home Assistant's own files hold (of
  // what has a state, or is switched off in the registry), the helpers made in its pages, and what it holds itself.
  // A test makes the read come up short with snapMiss (what couldn't be read): refused, as the integration does
  _snapHome() {
    const miss = this.snapMiss || [];
    if (miss.length) throw new HAError('incomplete', `${miss.length} item${miss.length === 1 ? '' : 's'} couldn't be read from Home Assistant just now (${miss.slice(0, 3).join(', ')}${miss.length > 3 ? ', …' : ''})`);
    this.snapReads = (this.snapReads || 0) + 1;
    const items = {};
    for (const e of this.entities.values()) {
      const dom = e.entity_id.split('.')[0];
      if (!this.states.has(e.entity_id) && !e.disabled_by) continue;
      if (!e.unique_id) continue;
      const cfg = dom === 'automation' && e.platform === dom ? this.autos[e.unique_id] : dom === 'script' && e.platform === dom ? this.scripts[e.unique_id]
        : dom === 'scene' && e.platform === 'homeassistant' ? (this.sceneCfgs || {})[e.unique_id] : null;
      if (cfg) items[dom + ':' + e.entity_id] = { dom, entity_id: e.entity_id, id: String(e.unique_id), cfg: clone(cfg) };
    }
    const lists = this.helperLists || snapshot().helperLists || {};
    for (const dom of Object.keys(lists).sort()) for (const it of lists[dom] || []) {
      const cfg = clone(it); delete cfg.id;
      items[`helper:${dom}:${it.id}`] = { dom, id: String(it.id), cfg };
    }
    Object.assign(items, this._snapOwn());
    return Object.fromEntries(Object.keys(items).sort().map((k) => [k, items[k]]));
  }
  _snapPolicy() { return this.snapPolicy || (this.snapPolicy = { keep_open: 5, keep_write: 20 }); }
  _snapUsage() {
    const snaps = this.snaps || [];
    const bytesOf = (list) => {
      const seen = new Set();
      let total = 0;
      for (const s of list) for (const v of Object.values(s.items || {})) {
        const raw = JSON.stringify(v);
        if (!seen.has(raw)) { seen.add(raw); total += Buffer.byteLength(raw); }
      }
      return total;
    };
    const named = snaps.filter((x) => x.meta.reason === 'named');
    return { total_bytes: bytesOf(snaps), named_bytes: bytesOf(named), max_bytes: 80000000, max_named_bytes: 50000000, max_named: 25, named_count: named.length };
  }
  _snapPrune() {
    const pol = this._snapPolicy(), snaps = this.snaps || [];
    const opens = snaps.filter((x) => x.meta.reason === 'open');
    const writes = snaps.filter((x) => x.meta.reason === 'write');
    const drop = new Set([
      ...opens.slice(0, Math.max(0, opens.length - pol.keep_open)).map((x) => x.meta.id),
      ...writes.slice(0, Math.max(0, writes.length - pol.keep_write)).map((x) => x.meta.id),
    ]);
    if (drop.size) this.snaps = snaps.filter((x) => !drop.has(x.meta.id));
    return drop.size;
  }
  _admin() { if (!this.admin) throw new HAError('unauthorized', 'Unauthorized'); }

  // a subscription's answer; render_template answers at once that templates are the real Home Assistant's
  async _subscribed(msg) {
    switch (msg.type) {
      case 'subscribe_events': case 'subscribe_trigger': case 'logbook/event_stream': case 'mqtt/subscribe': return null;
      case 'functions_board/subscribe': this._admin(); return null;
      case 'render_template': return null;
      // Home Assistant's preview of a template helper: only on a flow it has, at a template step
      case 'template/start_preview': {
        this._admin();
        const fl = msg.flow_type === 'options_flow' ? (this._tplOptFlows || {})[msg.flow_id] : (this._tplFlows || {})[msg.flow_id];
        if (!fl || (msg.flow_type === 'config_flow' && fl.step !== 'form')) throw new HAError('unknown_flow', 'Flow not found');
        return null;
      }
      // purpose-specific triggers and conditions: Home Assistant's own descriptions, recorded, sent at once
      case 'trigger_platforms/subscribe': case 'condition_platforms/subscribe': return null;
      default: return this._unknown(msg.type);
    }
  }

  async ws(m) {
    const ent = (id) => this.entities.get(id);
    // a test's own answer for one message type (a value, or a function of the message): fake.answers[type]
    // (a function may wait, or throw: a failure as Home Assistant would send it, { code, message })
    if (this.answers && Object.prototype.hasOwnProperty.call(this.answers, m.type)) { const a = this.answers[m.type]; return clone(typeof a === 'function' ? await a(m) : a); }
    // (0.39.0b11) a function is named or it isn't one: refused as the integration's own schemas do (a list drawn for a function that was
    // being deleted asked for it by no name, and nothing here noticed)
    if (/^functions_board\//.test(m.type) && 'label' in m && typeof m.label !== 'string') throw new HAError('invalid_format', `expected str at 'label'. Got ${m.label === null ? 'None' : m.label}`);
    // what the integration reads of a function, and what a test says of the rest (fake-reads.js)
    if (/^functions_board\/(version_(now|save|overwrite|plan|apply|check|settings)|parked(_back|_delete)?|kept(_get|_drop|_restore)?|yaml_copy|item_delete|pause_state|fn_onoff(_check|_back)?|snapshot_(plan|apply|check))$/.test(m.type)) return clone(await reads(this, m));
    switch (m.type) {
      // registries
      case 'config/entity_registry/list': return [...this.entities.values()];
      case 'config/entity_registry/list_for_display': return { entities: [...this.entities.values()].map((e) => ({ ei: e.entity_id, lb: e.labels || [] })), entity_categories: {} };
      case 'config/entity_registry/get': { const e = ent(m.entity_id); if (!e) throw new HAError('not_found', 'Entity not found'); return Object.assign({ aliases: [], options: {}, capabilities: null, device_class: null, original_device_class: null, original_icon: null }, e); }
      case 'config/entity_registry/update': {
        const e = ent(m.entity_id); if (!e) throw new HAError('not_found', 'Entity not found');
        const changes = {};
        // (0.37.1b6) categories as Home Assistant takes them: merged into what it has, a scope given null taken off
        const had = e.categories || {};
        for (const k of ['labels', 'categories', 'name', 'icon', 'area_id', 'disabled_by', 'hidden_by', 'aliases']) if (k in m) { e[k] = clone(m[k]); changes[k] = true; }
        if (m.categories) e.categories = Object.fromEntries(Object.entries(Object.assign({}, had, m.categories)).filter(([, v]) => v != null));
        e.modified_at = this._now() / 1000;
        // (0.37.1) a new entity id, as Home Assistant renames one: refused when something has it
        if (m.new_entity_id && m.new_entity_id !== e.entity_id) {
          const old = e.entity_id, nu = m.new_entity_id;
          if (this.entities.has(nu) || this.states.has(nu)) throw new HAError('invalid_info', 'Entity with this ID is already registered');
          this.entities.delete(old); e.entity_id = nu; this.entities.set(nu, e);
          const st = this.states.get(old);
          if (st) { this.states.delete(old); this.states.set(nu, Object.assign(st, { entity_id: nu })); }
          if (this.autoByEntity[old]) { this.autoByEntity[nu] = this.autoByEntity[old]; delete this.autoByEntity[old]; }
          await this.push();
          await this.emit('entity_registry_updated', { action: 'update', entity_id: nu, old_entity_id: old, changes: Object.assign(changes, { entity_id: old }) });
          return { entity_entry: e };
        }
        await this.emit('entity_registry_updated', { action: 'update', entity_id: e.entity_id, changes });
        return { entity_entry: e };
      }
      case 'config/entity_registry/remove': this.entities.delete(m.entity_id); await this.emit('entity_registry_updated', { action: 'remove', entity_id: m.entity_id }); return null;
      case 'config/device_registry/list': return this.devices;
      case 'config/device_registry/update': { const d = this.devices.find((x) => x.id === m.device_id); if (!d) throw new HAError('not_found', 'Device not found'); for (const k of ['labels', 'area_id', 'name_by_user', 'disabled_by']) if (k in m) d[k] = clone(m[k]); await this.emit('device_registry_updated', { action: 'update', device_id: d.id, changes: {} }); return d; }
      case 'config/area_registry/list': return this.areas;
      case 'config/area_registry/update': { const a = this.areas.find((x) => x.area_id === m.area_id); if (a) for (const k of ['labels', 'name']) if (k in m) a[k] = clone(m[k]); return a; }
      case 'config/floor_registry/list': return this.floors;
      case 'config/label_registry/list': return this.labels;
      case 'config/label_registry/create': {
        let id = slug(m.name), n = 2; while (this.labels.some((l) => l.label_id === id)) id = slug(m.name) + '_' + n++;
        const l = { label_id: id, name: m.name, icon: m.icon || null, color: m.color || null, description: m.description || null, created_at: this._now() / 1000, modified_at: this._now() / 1000 };
        this.labels.push(l); await this.emit('label_registry_updated', { action: 'create', label_id: id }); return l;
      }
      case 'config/label_registry/update': { const l = this.labels.find((x) => x.label_id === m.label_id); if (!l) throw new HAError('not_found', 'Label not found'); for (const k of ['name', 'icon', 'color', 'description']) if (k in m) l[k] = m[k]; l.modified_at = this._now() / 1000; await this.emit('label_registry_updated', { action: 'update', label_id: l.label_id }); return l; }
      case 'config/label_registry/delete': {
        this.labels = this.labels.filter((x) => x.label_id !== m.label_id);
        for (const e of this.entities.values()) if ((e.labels || []).includes(m.label_id)) e.labels = e.labels.filter((x) => x !== m.label_id);
        for (const d of this.devices) if ((d.labels || []).includes(m.label_id)) d.labels = d.labels.filter((x) => x !== m.label_id);
        for (const ar of this.areas) if ((ar.labels || []).includes(m.label_id)) ar.labels = ar.labels.filter((x) => x !== m.label_id);
        await this.emit('label_registry_updated', { action: 'remove', label_id: m.label_id }); return null;
      }
      case 'config/category_registry/list': return this.categories[m.scope] || [];
      case 'config/category_registry/create': { const c = { category_id: crypto.randomBytes(13).toString('hex').toUpperCase(), name: m.name, icon: m.icon || null, created_at: this._now() / 1000, modified_at: this._now() / 1000 }; (this.categories[m.scope] = this.categories[m.scope] || []).push(c); return c; }
      // (0.37.1b6) as Home Assistant does, what is filed under it is filed nowhere in that scope then
      case 'config/category_registry/delete': this.categories[m.scope] = (this.categories[m.scope] || []).filter((c) => c.category_id !== m.category_id); for (const e of this.entities.values()) if ((e.categories || {})[m.scope] === m.category_id) { e.categories = Object.assign({}, e.categories); delete e.categories[m.scope]; } return null;
      case 'config/auth/list': return this.users;
      // dashboards (0.20.1: Replace lists cards that use what it replaces): the test config has only the one Home
      // Assistant makes by itself, which has no stored config
      case 'lovelace/dashboards/list': return clone(this.dashboards || []);
      case 'lovelace/config': { const c = (this.dashCfgs || {})[m.url_path || '']; if (!c) throw new HAError('config_not_found', 'No config found.'); return clone(c); }
      case 'config_entries/get': return m.domain === 'functions_board' ? this.entries : (this.helperEntries || []).filter((e) => e.domain === m.domain);
      case 'manifest/list': return this.manifests;
      case 'frontend/get_translations': return { resources: {} };
      case 'frontend/get_user_data': return { value: this.userData[m.key] === undefined ? null : clone(this.userData[m.key]) };
      case 'frontend/set_user_data': this.userData[m.key] = clone(m.value); return null;
      // automations and scripts
      case 'automation/config': {
        if (this.autoByEntity[m.entity_id]) return { config: clone(this.autoByEntity[m.entity_id]) };
        const s = this.states.get(m.entity_id), id = s && s.attributes.id;
        if (id && this.autos[id]) return { config: clone(this.autos[id]) };
        throw new HAError('not_found', 'Entity not found');
      }
      case 'script/config': {
        const oid = String(m.entity_id || '').replace(/^script\./, '');
        if (this.scripts[oid]) return { config: clone(this.scripts[oid]) };
        // one set up in YAML (a test's): Home Assistant hands its config back here, though config/script/config has none
        if (this.scriptByEntity && this.scriptByEntity[m.entity_id]) return { config: clone(this.scriptByEntity[m.entity_id]) };
        throw new HAError('not_found', 'Entity not found');
      }
      case 'device_automation/trigger/list': return clone((this.devTrig[m.device_id] || {}).list || []);
      case 'device_automation/trigger/capabilities': { const d = this.devTrig[m.trigger && m.trigger.device_id]; return clone((d && d.caps && d.caps[trigKey(m.trigger)]) || {}); }
      case 'mqtt/device/debug_info': { const d = this.devTrig[m.device_id]; return clone((d && d.mqtt) || { entities: [], triggers: [] }); }
      case 'trace/list': return clone((this.traces || []).filter((t) => !m.domain || t.domain === m.domain));
      case 'trace/get': { const t = (this.traceDetails || {})[m.run_id]; if (t) return clone(t); throw new HAError('not_found', 'The trace could not be found'); }
      // the logbook (0.26.0): rows a test gives in fake.logbook, as a real Home Assistant writes them
      case 'logbook/get_events': {
        const from = Date.parse(m.start_time) / 1000, to = m.end_time ? Date.parse(m.end_time) / 1000 : Infinity, ents = m.entity_ids ? new Set(m.entity_ids) : null;
        return clone((this.logbook || []).filter((r) => r.when >= from && r.when <= to && (!ents || ents.has(r.entity_id))).sort((a, b) => a.when - b.when));
      }
      case 'logbook/get_action_calls': return [];
      case 'extract_from_target': return { referenced_entities: [], referenced_devices: [], referenced_areas: [], missing_devices: [], missing_areas: [], missing_floors: [], missing_labels: [] };
      case 'validate_config': return Object.fromEntries(['triggers', 'conditions', 'actions', 'trigger', 'condition', 'action'].filter((k) => k in m).map((k) => [k, { valid: true, error: null }]));
      case 'test_condition': return { result: true };
      case 'fire_event': await this.emit(m.event_type, m.event_data || {}); return { context: { id: 'x' } };
      case 'call_service': return this.service(m.domain, m.service, m.service_data, m.target);
      case 'mobile_app_notification_action': return null;
      case 'supervisor/api': throw new HAError('unknown_command', 'Unknown command.');
      // Home Assistant's own motion light blueprint, as blueprint/list gives it (the contract test holds its shape); a test
      // that tries a blueprint's inputs in the sandbox teaches the fake to fill it in (bpSubstitute)
      case 'blueprint/list': return m.domain === 'automation' ? clone(Object.assign({}, BLUEPRINTS, this.blueprints)) : {};
      case 'search/related': { const dm = m.item_type.replace('_blueprint', ''), mine = Object.entries(dm === 'automation' ? this.autos : this.scripts).filter(([, c]) => c.use_blueprint && c.use_blueprint.path === m.item_id).map(([id]) => { const e = [...this.entities.values()].find((x) => x.platform === dm && String(x.unique_id) === id); return e && e.entity_id; }).filter(Boolean); return mine.length ? { [dm]: mine } : {}; }
      case 'blueprint/substitute': if (this.bpSubstitute) return this.bpSubstitute(m); throw new HAError('not_found', 'Blueprint not found');
      // the integration's own commands (websocket.py)
      case 'functions_board/get': this._admin(); return { data: clone(this.store.data), revs: clone(this.store.revs), set_up: true, fn_rev: this.fnRev || 0, version: this.intVersion || BOARD_VERSION, parking: this._reads.parking(), changed: clone(this.changed || {}) };
      case 'functions_board/set': {
        this._admin();
        if (m.if_empty && Array.isArray((this.store.data || {}).functions)) return { taken: true };
        const data = clone(m.data); delete data.revs;
        this.store.data = data;
        const layouts = data.layouts && typeof data.layouts === 'object' ? data.layouts : {};
        this.store.revs = Object.fromEntries(Object.keys(layouts).map((l) => [l, (this.store.revs[l] || 0) + 1]));
        await this.notifyStore({ what: 'all', client: m.client || '' });
        return null;
      }
      // (0.39.0b9) the board's own data, changed in parts, all of it or none (boarddata.py; tests/lib/boarddata.js is its copy here)
      case 'functions_board/change': this._admin(); return this.boardChange(m.parts, { dry: m.dry, force: m.force, client: m.client });
      // ... asked for the old way, as a page from before 0.39.0b9 does (and a test, for another board)
      case 'functions_board/set_functions': {
        this._admin();
        const r = await this.boardChange([Object.assign({ op: 'functions', to: m.functions }, m.rev != null ? { on: m.rev } : {})], m);
        return r.done ? { rev: this.fnRev || 0 } : { conflict: true, rev: this.fnRev || 0, functions: (this.store.data.functions || []).slice() };
      }
      case 'functions_board/set_layout': {
        this._admin();
        const r = await this.boardChange([Object.assign({ op: 'layout', label: m.label, to: m.layout }, m.rev != null ? { on: m.rev } : {})], m);
        return r.done ? { rev: this.store.revs[m.label] || 0 } : { conflict: true, rev: this.store.revs[m.label] || 0, layout: clone(((this.store.data || {}).layouts || {})[m.label]) || null };
      }
      case 'history/history_during_period': {
        const from = Date.parse(m.start_time), to = m.end_time ? Date.parse(m.end_time) : Date.now(), ids = m.entity_ids || [];
        const h = this._historyOf = typeof this.history === 'function' ? this.history(from, to, ids) : this.history;
        return Object.fromEntries(ids.filter((k) => (h && h[k]) || this.states.has(k)).map((k) => [k, h && h[k] ? clone(h[k])
          : [Object.assign({ s: this.states.get(k).state, lu: from / 1000 }, m.no_attributes ? {} : { a: clone(this.states.get(k).attributes || {}) })]]));
      }
      // (0.37.0) when templates were last true, as the integration keeps it (tplwatch.py): a test sets fake.tplWatch
      // ({ since, sensors, autos }, times in seconds; what was dismissed is in fake.aside); with none set, it has watched nothing yet
      case 'functions_board/template_watch': {
        this._admin();
        // (an integration from before 0.37.0, updated and not yet restarted, has no such command)
        if (this.tplWatchOff) throw new HAError('unknown_command', 'Unknown command.');
        const w = this.tplWatch || {};
        return clone({ now: Date.now() / 1000, since: w.since || Date.now() / 1000, beat: w.beat || Date.now() / 1000, gaps: w.gaps || [], sensors: w.sensors || {}, autos: w.autos || {}, dismissed: Object.fromEntries(Object.entries(this.aside || {}).filter(([k]) => /^(sensor|trigger)\|/.test(k))) });
      }
      // (0.37.2) the template marks the board sees: one different from the kept mark starts the item's clock again
      case 'functions_board/template_watch_marks': {
        this._admin();
        if (this.tplWatchOff) throw new HAError('unknown_command', 'Unknown command.');
        const w = this.tplWatch || (this.tplWatch = {}), now = Date.now() / 1000, reset = {};
        Object.entries(m.marks || {}).forEach(([key, sig]) => {
          const [kind, eid] = key.split('|'), rec = ((kind === 'sensor' ? w.sensors : w.autos) || {})[eid];
          if (!rec || rec.sig === sig) return;
          if (rec.sig) { rec.reset = now; reset[key] = now; }
          rec.sig = sig;
        });
        (this.marksSent = this.marksSent || []).push(clone(m.marks || {}));
        return { reset };
      }
      // (0.39.0) the events the recorder kept (pastevents.py): a test sets fake.past ({ events: [{ t, type, data, by }], starts:
      // [{ t, id, source, call }], before, left_out, until: up to when nothing is missing }, times in seconds), or fake.pastOff for an integration from before it
      case 'functions_board/past_events': {
        this._admin();
        if (this.pastOff) throw new HAError('unknown_command', 'Unknown command.');
        const p = this.past || {}, left = (m.event_types || []).concat('automation_triggered').filter((x) => (p.left_out || []).includes(x)), within = (x) => x.t >= m.start && x.t <= m.end;
        return clone({ whose: Object.fromEntries(Object.entries(p.whose || {}).filter(([k]) => (m.entities || []).includes(k)).map(([k, l]) => [k, l.filter((x) => x[0] >= m.start && x[0] <= m.end)])), events: (p.events || []).filter((e) => within(e) && (m.event_types || []).includes(e.type) && !left.includes(e.type)), starts: (p.starts || []).filter((s) => within(s) && (m.automations || []).includes(s.id)), until: p.until == null ? null : p.until, left_out: left, heard: { items: ((p.heard || {}).items || []).filter(within), since: (p.heard || {}).since || {} } });
      }
      // (0.39.0) what is not as usual, as the integration judges it (early.py): a test sets fake.early ({ found, failed, runs },
      // times in seconds)
      // (0.39.0) each automation's days (days.py): a test sets fake.activity ({ today, days: { id: { date: [ran, failed, secs, stopped, more] } } })
      case 'functions_board/activity': { this._admin(); const a = clone(Object.assign({ now: Date.now() / 1000, today: this.day(), since: Date.now() / 1000, days: {} }, this.activity || {}));
        // (asked for some automations: their stops one by one too, as the integration answers; a test sets fake.activity.stops)
        if (m.ids) { const only = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => m.ids.includes(k))); a.days = only(a.days); a.stops = only(a.stops); a.edited = only(a.edited); a.stops_cut = only(a.stops_cut); } else { delete a.stops; delete a.edited; delete a.stops_cut; }
        return a; }
      case 'functions_board/early': this._admin(); return clone(Object.assign({ now: Date.now() / 1000, since: Date.now() / 1000, found: [], failed: {}, runs: {} }, this.early || {}));
      // (0.39.0) what was changed about a function and what its checks said (fnlog.py): a test sets fake.fnlog ({ label: [rows] },
      // times in seconds) and fake.logChanges ({ row id: { entity: [before, after] } })
      case 'functions_board/log': this._admin(); return clone({ now: Date.now() / 1000, days: this.logDays == null ? 90 : this.logDays, rows: (this.fnlog || {})[m.label] || [] });
      case 'functions_board/log_change': this._admin(); return clone({ items: (this.logChanges || {})[m.row] || null });
      // (0.39.0) a deleted piece made again from the log (deletes.py: remake_logged): a test sees what was asked (fake.remade)
      case 'functions_board/log_remake': this._admin(); (this.remade = this.remade || []).push({ label: m.label, row: m.row, entity_id: m.entity_id }); return { ok: true, entity_id: m.entity_id, was: m.entity_id, rows: [], notes: [] };
      case 'functions_board/log_keep': this._admin(); this.logDays = m.days; if (!m.days) this.fnlog = {}; return { days: m.days };
      // (0.39.0b9) how a function's checks came out in a board's sandbox, kept beside them with what they were run on (checks.py);
      // and in the function's list, when it says something new and each of them stands
      case 'functions_board/check_results': {
        this._admin();
        // (fake.holdResults: a promise it waits for first, as an answer held up on its way)
        if (this.holdResults) await this.holdResults;
        const label = m.label, marks = boarddata.marksOf(this.checks[label]), rules = marks['fn-rules'] || null;
        const asked = (m.rules || null) !== rules || m.answers !== ANSWERS ? [] : m.rows.filter((r) => r.id !== 'fn-rules' && marks[r.id] === r.of && m.sets[r.with]);
        const same = new Map(asked.map((r) => [r, this._givenSame(label, this.checks[label].find((c) => c.id === r.id), m.sets[r.with])])), took = asked.filter((r) => same.get(r)), other = asked.filter((r) => same.get(r) === false).map((r) => r.id);
        (this.resultsSent = this.resultsSent || []).push({ label, ids: m.rows.map((r) => r.id), took: took.map((r) => r.id), sets: clone(m.sets) });
        this.checkResults = this.checkResults || {};
        // (0.39.0b16) a run told again as it is kept already changes nothing for the other boards (websocket.py: news)
        const had = this._checkSaid(label), stood = (s, id) => (s[id] ? s[id].run + s[id].current : null);
        if (took.length) this.checkResults[label] = Object.assign({}, this.checkResults[label], Object.fromEntries(took.map((r) => [r.id, Object.assign({ of: r.of, rules, given: m.sets[r.with], how: r.how, at: Date.now() / 1000, ha: this.config.version }, r.why ? { why: r.why.slice(0, 300) } : {})])));
        const said = this._checkSaid(label), names = Object.fromEntries((this.checks[label] || []).filter((c) => c.id !== 'fn-rules').map((c) => [c.id, c.name]));
        if (took.length && this.logDays !== 0 && Object.keys(names).every((id) => said[id] && said[id].current)) {
          const row = Object.fromEntries(['ok', 'failed', 'unsure'].map((h) => [h, Object.entries(said).filter(([, r]) => r.how === h).map(([id, r]) => Object.assign({ id, name: names[id] }, r.why ? { why: r.why } : {}))]));
          const rows = ((this.fnlog || (this.fnlog = {}))[label] = this.fnlog[label] || []), last = rows.filter((r) => r.kind === 'checks').pop(), key = (r) => JSON.stringify(['ok', 'failed', 'unsure'].map((k) => (r[k] || []).map((x) => x.id).sort()));
          if (!last || key(last) !== key(row) || rows.slice(rows.indexOf(last) + 1).some((r) => r.kind === 'edited' || r.kind === 'version_made_active')) { rows.push(Object.assign({ id: 'k' + rows.length, at: Date.now() / 1000, kind: 'checks' }, row)); await this.notifyStore({ what: 'log', label, client: '' }); }
        }
        if (took.some((r) => stood(had, r.id) !== stood(said, r.id))) await this.notifyStore({ what: 'results', label, client: m.client || '' });
        return clone({ now: Date.now() / 1000, known: true, took: took.map((r) => r.id), other, results: this._checkSaid(label), look: this._look() });
      }
      // functions merged (merging.py): a test gives the plan (fake.mergePlan: it, or (m) => it) and the answer; what a merge really
      // does is tried on Home Assistant's own core (tests/core/merge.test.js)
      case 'functions_board/fn_merge_plan': this._admin(); if (!this.mergePlan) return this._unknown('functions_board/fn_merge_plan with no fake.mergePlan'); return clone(typeof this.mergePlan === 'function' ? await this.mergePlan(m) : this.mergePlan);
      case 'functions_board/fn_merge': this._admin(); (this.merges = this.merges || []).push(clone(m)); return clone(typeof this.mergeAnswer === 'function' ? await this.mergeAnswer(m) : this.mergeAnswer || { op: 'm' + this.merges.length, pieces: 1 });
      case 'functions_board/fn_merge_check': this._admin(); return { changed: clone(this.mergeChanged || []) };
      case 'functions_board/fn_merge_back': this._admin(); (this.mergesBack = this.mergesBack || []).push(clone(m)); return { pieces: 1, labels: [] };
      // (0.39.0) what was set aside across the home (setaside.py): a test sets fake.aside ({ key: { level, sig, at, note } })
      case 'functions_board/aside': this._admin(); return clone({ now: Date.now() / 1000, items: this.aside || {} });
      case 'functions_board/set_aside': {
        this._admin();
        const p = String(m.key).split('|'), mk = /^([a-z]+)(:[a-z0-9]{1,16})?$/.exec(p[0]) || [], kind = !!mk[2] === (mk[1] === 'found') && { found: [2, ['meant']], sensor: [2, ['week', 'month']], trigger: [2, ['week', 'month']], conflict: [4, ['meant']], blocked: [2, ['meant']], stopped: [2, ['meant']], slower: [2, ['meant']], busier: [2, ['meant']], quiet: [2, ['meant']], nostart: [2, ['meant']] }[mk[1]];
        if (!kind || p.length !== kind[0] || !p.slice(1).every((x) => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(x))) throw new HAError('bad_key', 'That can\'t be set aside');
        if (m.level && !kind[1].includes(m.level)) throw new HAError('bad_level', 'That can\'t be set aside');
        this.aside = this.aside || {};
        if (m.level) this.aside[m.key] = Object.assign({ level: m.level, sig: String(m.sig || '').slice(0, 64), at: Date.now() / 1000 }, m.note && m.note.trim() ? { note: m.note.trim() } : {}); else delete this.aside[m.key];
        await this.notifyStore({ what: 'aside', client: m.client || '' });
        return clone({ now: Date.now() / 1000, items: this.aside });
      }
      case 'functions_board/sources': {
        this._admin();
        // (0.37.1) as the integration's schema: at most 500 entities a call (MAX_SOURCES); and those it couldn't look
        // into (a test's sourcesUnread)
        if ((m.entity_ids || []).length > 500) throw new HAError('invalid_format', 'length of value must be at most 500 for dictionary value @ data[\'entity_ids\']');
        return { sources: Object.fromEntries((m.entity_ids || []).filter((k) => this.sources[k]).map((k) => [k, clone(this.sources[k])])), unread: (m.entity_ids || []).filter((k) => (this.sourcesUnread || []).includes(k)) };
      }
      // (0.39.2) what is edited and not deployed (undeployed.py): fake.undeployed ({ entity id: row with n }); and a helper made in the UI as its
      // settings would make it (sources.py: rule_with), of the entities its templates name
      case 'functions_board/undeployed': this._admin(); return clone({ items: this.undeployed || {} });
      case 'functions_board/undeployed_set': {
        this._admin();
        const all = this.undeployed = this.undeployed || {}, was = all[m.entity_id] || null;
        if ((was ? was.n : null) !== (m.on == null ? null : m.on)) return clone({ done: false, now: was });
        if (m.draft) all[m.entity_id] = Object.assign(clone(m.draft), { n: this.undeployedN = (this.undeployedN || 0) + 1, at: Date.now() / 1000 }); else delete all[m.entity_id];
        await this.notifyStore({ what: 'undeployed', client: m.client || '' });
        return { done: true, n: m.draft ? this.undeployedN : null };
      }
      case 'functions_board/helper_with': {
        this._admin();
        const reg = this.entities.get(m.entity_id), entry = reg && (this.helperEntries || []).find((e) => e.entry_id === reg.config_entry_id);
        if (!entry || entry.domain !== 'template' || this.helperLost) return { helper: null };
        const of = (options) => { const entities = [...new Set((JSON.stringify(options).match(/\b[a-z_]+\.[a-z0-9_]+\b/g) || []).filter((x) => this.states.has(x)))];
          return { entities, domains: [], all: false, rule: { kind: 'entry', domain: entry.domain, id: entry.entry_id, title: entry.title, version: [1, 1], options, entities, keeps: false } }; };
        const now = clone(entry.options);
        return { helper: { saved: of(now), edited: of(Object.assign(Object.fromEntries(Object.entries(now).filter(([k]) => !m.fields.includes(k))), clone(m.values))) } };
      }
      case 'functions_board/zwave_values': this._admin(); return clone(this.zwave[m.device_id] || null);
      // Template Studio (0.17.0): Home Assistant's own parse of a template, as tests/tpl/make_parsed.py recorded it for
      // the corpus (tests/tpl/corpus.json); what this Home Assistant's templates have, from the catalogue made from it
      // (0.39.0b16) a scenario of the sandbox: played by Home Assistant's own core, as the integration has it played (tests/lib/bench.js).
      // fake.benchLag: how long the way there and back takes; fake.benchFails: what goes wrong instead; fake.led: _ledTo
      case 'functions_board/bench': {
        this._admin();
        if (this.benchLag) await new Promise((r) => setTimeout(r, this.benchLag));
        if (this.benchFails) throw new HAError('unknown_error', this.benchFails);
        return (this._bench = this._bench || playOn(() => this.home(), (id, s) => this._ledTo(id, s)))(m);
      }
      case 'functions_board/template_parse': {
        this._admin();
        // (Home Assistant's Jinja reads \r\n and \r as \n before parsing: so does this)
        const got = TPL_PARSED.get(m.template) || TPL_PARSED.get(String(m.template).replace(/\r\n?/g, '\n'));
        return got ? clone(got) : this._unknown('functions_board/template_parse of a template not in tests/tpl/corpus.json: ' + String(m.template).slice(0, 60));
      }
      case 'functions_board/template_env': {
        this._admin();
        // (tplLacks: names an older Home Assistant's templates don't have)
        const kind = (k) => Object.fromEntries(Object.entries(TPL_CATALOG[k]).filter(([n]) => !(this.tplLacks || []).includes(n)).map(([n, e]) => [n, { limited: e.limited }]));
        return { version: this.ha && this.ha.version ? this.ha.version : TPL_HA_VERSION, globals: kind('globals'), filters: kind('filters'), tests: kind('tests') };
      }
      case 'functions_board/nodered': this._admin(); return { kept: clone(this.nodered) };
      case 'functions_board/nodered_keep': this._admin(); this.nodered = { at: this._now(), slug: m.slug, groups: clone(m.groups) }; await this.notifyStore({ what: 'nodered', client: m.client || '' }); return null;
      case 'functions_board/checks': {
        this._admin();
        const revs = this.checkRevs || {}, now = Date.now() / 1000, all = Object.keys(this.checks);
        return clone(m.label != null ? { now, checks: this.checks[m.label] || [], rev: revs[m.label] || 0, marks: boarddata.marksOf(this.checks[m.label]), results: this._checkSaid(m.label), look: this._look() }
          : { now, checks: this.checks, revs, marks: Object.fromEntries(all.map((l) => [l, boarddata.marksOf(this.checks[l])])), results: Object.fromEntries(all.map((l) => [l, this._checkSaid(l)])), look: this._look() });
      }
      case 'functions_board/set_checks': {
        this._admin();
        // (all of a function's checks at once: a page from before 0.39.0b9, or a test, for another board)
        if (!Array.isArray(m.checks) || m.checks.length > 50) throw new HAError('invalid_format', 'Checks not stored: malformed check entry');
        const cur = (this.checkRevs || {})[m.label] || 0, was = this.checks[m.label] || [];
        if (m.rev != null && m.rev !== cur) return { conflict: true, rev: cur, checks: clone(was) };
        const parts = was.filter((c) => !m.checks.some((x) => x.id === c.id)).map((c) => ({ op: 'check', label: m.label, id: c.id, to: null })).concat(m.checks.map((c, at) => ({ op: 'check', label: m.label, id: c.id, to: c, at })));
        const r = await this.boardChange(parts, { force: true, client: m.client });
        if (!r.done) throw new HAError('invalid_format', 'Checks not stored: malformed check entry');
        return { rev: (this.checkRevs || {})[m.label] || 0 };
      }
      // snapshots of the whole home (0.22.0, retention & delete 0.23.0): parts kept under a token, then taken;
      // automatic snapshots deduped and pruned per category (open vs write); named never pruned
      case 'functions_board/snapshots': this._admin(); return { snapshots: (this.snaps || []).map((x) => x.meta), policy: clone(this._snapPolicy()), usage: this._snapUsage() };
      case 'functions_board/snapshot_get': { this._admin(); const x = (this.snaps || []).find((y) => y.meta.id === m.snapshot_id); if (!x) throw new HAError('not_found', 'No such snapshot'); return { snapshot: clone(x.meta), items: clone(x.items) }; }
      case 'functions_board/snapshot_delete': {
        this._admin();
        const before = (this.snaps || []).length;
        this.snaps = (this.snaps || []).filter((y) => y.meta.id !== m.snapshot_id);
        if (this.snaps.length === before) throw new HAError('not_found', 'No such snapshot');
        return { deleted: m.snapshot_id };
      }
      case 'functions_board/snapshot_settings': {
        this._admin();
        const pol = this._snapPolicy();
        if (m.keep_open === undefined && m.keep_write === undefined) return { policy: clone(pol), usage: this._snapUsage() };
        const valid = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100;
        const ko = m.keep_open === undefined ? pol.keep_open : m.keep_open;
        const kw = m.keep_write === undefined ? pol.keep_write : m.keep_write;
        if (!valid(ko) || !valid(kw)) throw new HAError('bad_policy', 'Keep count must be a whole number from 1 to 100');
        this.snapPolicy = { keep_open: ko, keep_write: kw };
        const pruned = this._snapPrune();
        return { policy: clone(this.snapPolicy), pruned, usage: this._snapUsage() };
      }
      // the whole home as a snapshot would keep it now (0.38.0: read by the integration itself)
      case 'functions_board/snapshot_current': this._admin(); return { items: this._snapHome() };
      case 'functions_board/snapshot_take': {
        this._admin();
        (this.snapAsked = this.snapAsked || []).push(m.reason);
        // a test can hold a snapshot (snapGate: a promise), as a large home takes a while to gather and keep
        if (this.snapGate) await this.snapGate;
        if (this.snapFail === 'too_many') throw new HAError('too_many', 'At most 25 named snapshots are kept — delete one to make room');
        if (this.snapFail === 'named_full') throw new HAError('named_full', 'Named snapshots use 49.5 MB of their 50 MB limit — delete one to make room');
        if (this.snapFail) throw new HAError('full', 'Snapshots are full — delete one to make room');
        this.snaps = this.snaps || [];
        const items = this._snapHome();
        const print = JSON.stringify(Object.keys(items).sort().map((k) => [k, items[k]]));
        const lastSame = this.snaps.slice().reverse().find((x) => x.meta.reason === m.reason);
        // as the integration does (0.24.0): not kept again, but marked checked
        if (m.reason !== 'named' && lastSame && lastSame.print === print) { lastSame.meta.checked = Date.now() / 1000; return { snapshot: clone(lastSame.meta), stored: false }; }
        if (m.reason === 'named' && this.snaps.filter((x) => x.meta.reason === 'named').length >= 25) {
          throw new HAError('too_many', 'At most 25 named snapshots are kept — delete one to make room');
        }
        const seq = ++this._snapSeq || (this._snapSeq = 1);
        const meta = { id: 's' + seq, at: Date.now() / 1000, reason: m.reason, name: m.name || '', desc: m.desc || '', by: 'Test', print: String(seq), count: Object.keys(items).length, kinds: Object.keys(items).reduce((o, k) => { const x = k.split(':')[0]; if (x !== 'named') o[x] = (o[x] || 0) + 1; return o; }, {}), cause: m.what || '' };
        this.snaps.push({ meta, items, print });
        this._snapPrune();
        return { snapshot: clone(meta), stored: true };
      }
      case 'functions_board/versions': this._admin(); if (!('label' in m)) return { labels: Object.keys(this.versions || {}).filter((l) => (this.versions[l] || []).length).sort() }; return { versions: (this.versions[m.label] || []).map(meta), active: (this.vactive || {})[m.label] || null, fn: { extra: 'park' } };
      case 'functions_board/version_get': { this._admin(); const v = (this.versions[m.label] || []).find((x) => x.id === m.version_id); if (!v) throw new HAError('not_found', 'No such version'); return clone(v); }
      case 'functions_board/version_edit': { this._admin(); const v = (this.versions[m.label] || []).find((x) => x.id === m.version_id); if (!v) throw new HAError('not_found', 'No such version'); const key = (x) => String(x || '').trim().toLowerCase(); if (m.name != null && key(m.name) !== key(v.name) && (this.versions[m.label] || []).some((x) => x.id !== v.id && key(x.name) === key(m.name))) throw new HAError('name_taken', `This function has a version named "${String(m.name).trim()}" already: give this one another name`); if (m.name != null) v.name = String(m.name).trim(); if (m.desc != null) v.desc = m.desc; await this.notifyStore({ what: 'versions', label: m.label, client: m.client || '' }); return meta(v); }
      case 'functions_board/version_delete': {
        this._admin();
        const vs = this.versions[m.label] || [];
        if (m.version_id) { const i = vs.findIndex((x) => x.id === m.version_id); if (i < 0) throw new HAError('not_found', 'No such version'); vs.splice(i, 1); } else delete this.versions[m.label];
        if (this.vactive && this.vactive[m.label] && (!m.version_id || this.vactive[m.label].id === m.version_id)) delete this.vactive[m.label];
        await this.notifyStore({ what: 'versions', label: m.label, client: m.client || '' });
        return null;
      }
      // (the snapshot comes back as it went: the fake doesn't anonymise; tests/backend/test_privacy.py holds that)
      case 'functions_board/diagnostics': this._admin(); return Object.assign({ about: { integration: this.config.version, anonymised: !!m.anonymise, made_by: m.how || 'board' }, board: Object.assign({ functions: [], layouts: {} }, clone(this.store.data)), versions: {}, nodered: null }, m.snapshot ? { snapshot_now: clone(m.snapshot) } : {});
      default: {
        const hc = /^(input_boolean|input_number|input_select|input_text|input_datetime|input_button|timer|counter|schedule)\/(create|update|delete)$/.exec(m.type);
        if (hc) return this._helper(hc[1], hc[2], m);
        // a helper domain's list of the helpers made in the UI
        const d = /^([a-z_]+)\/list$/.exec(m.type);
        const lists = this.helperLists || snapshot().helperLists || {};
        if (d && d[1] in lists) return clone(lists[d[1]]);
        return this._unknown(m.type);
      }
    }
  }

  async api(method, p, body) {
    let m;
    if (method === 'GET' && p === 'events') return [...new Set(['state_changed', 'call_service', 'automation_triggered', 'script_started', 'timer.finished'])].map((e) => ({ event: e, listener_count: 1 }));
    if (method === 'GET' && /^config\/config_entries\/flow_handlers/.test(p)) return [];
    if ((m = p.match(/^states\/(.+)$/)) && method === 'POST') { await this.setState(decodeURIComponent(m[1]), body.state, body.attributes, this.stateLag); return clone(this.states.get(decodeURIComponent(m[1]))); }
    if ((m = p.match(/^config\/automation\/config\/(.+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (method === 'GET') { if (!this.autos[id]) throw new HAError('not_found', 'Resource not found'); return clone(this.autos[id]); }
      // (a test can hold a save on its way: saveGate, a promise)
      if (method === 'POST') { if (this.saveGate) await this.saveGate; this.autos[id] = Object.assign({ id }, clone(body)); await this._automationSaved(id); return { result: 'ok' }; }
      if (method === 'DELETE') { if (!this.autos[id]) throw new HAError('not_found', 'Resource not found'); delete this.autos[id]; await this._automationGone(id); return { result: 'ok' }; }
    }
    // a scene made in the editor: what it sets (the sandbox applies it)
    if ((m = p.match(/^config\/scene\/config\/(.+)$/)) && method === 'GET') { const c = (this.sceneCfgs || {})[decodeURIComponent(m[1])]; if (!c) throw new HAError('not_found', 'Resource not found'); return clone(c); }
    if ((m = p.match(/^config\/scene\/config\/(.+)$/)) && method === 'POST') { const sid = decodeURIComponent(m[1]); this.sceneCfgs = this.sceneCfgs || {}; this.sceneCfgs[sid] = clone(body); await this._sceneSaved(sid); return { result: 'ok' }; }
    if ((m = p.match(/^config\/script\/config\/(.+)$/))) {
      const oid = decodeURIComponent(m[1]);
      if (method === 'GET') { if (!this.scripts[oid]) throw new HAError('not_found', 'Resource not found'); return clone(this.scripts[oid]); }
      if (method === 'POST') { this.scripts[oid] = clone(body); await this._scriptSaved(oid); return { result: 'ok' }; }
      if (method === 'DELETE') { if (!this.scripts[oid]) throw new HAError('not_found', 'Resource not found'); delete this.scripts[oid]; this.states.delete('script.' + oid); this.entities.delete('script.' + oid); await this.push(); await this.emit('call_service', { domain: 'script', service: 'reload', service_data: {} }); return { result: 'ok' }; }
    }
    if ((m = p.match(/^config\/config_entries\/entry\/(.+)$/)) && method === 'DELETE') {
      const eid = m[1];
      this.entries = this.entries.filter((e) => e.entry_id !== eid);
      this.helperEntries = (this.helperEntries || []).filter((e) => e.entry_id !== eid);
      [...this.entities.values()].filter((e) => e.config_entry_id === eid).forEach((e) => { this.entities.delete(e.entity_id); this.states.delete(e.entity_id); delete this.sources[e.entity_id]; });
      await this.push();
      return { require_restart: false };
    }
    if (p === 'config/config_entries/flow' && method === 'POST' && body && body.handler === 'template') {
      // a test can hold the flow's start (tplFlowGate: a promise), as a slow Home Assistant would
      if (this.tplFlowGate) await this.tplFlowGate;
      this._tplFlows = this._tplFlows || {};
      const fid = 'tplflow_' + crypto.randomBytes(4).toString('hex');
      this._tplFlows[fid] = { step: 'menu', domain: 'sensor' };
      this.tplFlowsMade = (this.tplFlowsMade || 0) + 1;
      return { flow_id: fid, type: 'menu', step_id: 'user', menu_options: ['binary_sensor', 'sensor'] };
    }
    // a flow given up (the studio's preview closing): Home Assistant forgets it
    if ((m = p.match(/^config\/config_entries\/(options\/)?flow\/(tpl(?:flow|opt)_[a-f0-9]+)$/)) && method === 'DELETE') {
      const flows = m[1] ? (this._tplOptFlows || {}) : (this._tplFlows || {});
      if (!flows[m[2]]) throw new HAError('unknown_flow', 'Flow not found');
      delete flows[m[2]];
      return { message: null };
    }
    if ((m = p.match(/^config\/config_entries\/flow\/(tplflow_[a-f0-9]+)$/)) && method === 'POST') {
      const fl = (this._tplFlows || {})[m[1]];
      if (!fl) throw new HAError('unknown_flow', 'Flow not found');
      if (fl.step === 'menu' && body && body.next_step_id) {
        fl.step = 'form'; fl.domain = body.next_step_id;
        // as Home Assistant serialises it: availability is in the form's own section (additional_options), and since
        // 2027.1 so are an icon and a picture, with the delays in a section of their own (tplForm: '2027.1')
        const now = this.tplForm === '2027.1', delays = fl.domain === 'binary_sensor' ? [{ name: 'delay_on' }, { name: 'delay_off' }] : [];
        const schema = [{ name: 'name' }, { name: 'state' }, { name: 'device_class' }]
          .concat(fl.domain === 'sensor' ? [{ name: 'unit_of_measurement' }, { name: 'state_class' }] : [])
          .concat([{ name: 'device_id' }, { name: 'additional_options', type: 'expandable', schema: [{ name: 'availability' }].concat(now ? [{ name: 'icon' }, { name: 'picture' }] : delays) }])
          .concat(now && delays.length ? [{ name: 'delay_options', type: 'expandable', schema: delays }] : []);
        return { flow_id: m[1], type: 'form', step_id: fl.domain, data_schema: schema };
      }
      const dom = fl.domain, name = (body && body.name) || 'Template helper';
      let oid = slug(name) || 'template_helper', n = 2;
      while (this.states.has(dom + '.' + oid) || this.entities.has(dom + '.' + oid)) oid = (slug(name) || 'template_helper') + '_' + n++;
      const entId = dom + '.' + oid, entryId = 'tplentry_' + crypto.randomBytes(6).toString('hex');
      const entry = { entry_id: entryId, domain: 'template', title: name, options: Object.assign({ template_type: dom }, clone(body || {})) };
      this.helperEntries = (this.helperEntries || []).concat([entry]);
      this.entities.set(entId, { entity_id: entId, unique_id: entryId, platform: 'template', name: null, original_name: name, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: crypto.randomBytes(16).toString('hex'), has_entity_name: false, options: {}, config_entry_id: entryId, translation_key: null, created_at: this._now() / 1000, modified_at: this._now() / 1000 });
      const tplState = (body && body.state) || '', tplAvail = (body && body.additional_options && body.additional_options.availability) || '';
      const tpls = Object.assign({ state: tplState, ui: true, entry_id: entryId }, tplAvail ? { availability: tplAvail } : {});
      this.sources[entId] = { entities: [], domains: [], all: false, how: 'template', rule: Object.assign({ kind: 'template', state: tplState }, tplAvail ? { availability: tplAvail } : {}), templates: tpls };
      await this.setState(entId, dom === 'binary_sensor' ? 'off' : '0', Object.assign({ friendly_name: name }, body && body.unit_of_measurement ? { unit_of_measurement: body.unit_of_measurement } : {}, body && body.device_class ? { device_class: body.device_class } : {}));
      await this.emit('entity_registry_updated', { action: 'create', entity_id: entId });
      delete this._tplFlows[m[1]];
      return { type: 'create_entry', result: { entry_id: entryId, title: name } };
    }
    if (p === 'config/config_entries/options/flow' && method === 'POST') {
      const h = body && body.handler;
      const tplEntry = (this.helperEntries || []).find((e) => e.entry_id === h && e.domain === 'template');
      if (tplEntry) {
        this._tplOptFlows = this._tplOptFlows || {};
        const fid = 'tplopt_' + crypto.randomBytes(4).toString('hex');
        this._tplOptFlows[fid] = tplEntry;
        const opt = tplEntry.options || {};
        const fld = (name, val) => (val !== undefined ? { name, description: { suggested_value: val } } : { name });
        const avail = (opt.additional_options && opt.additional_options.availability !== undefined) ? opt.additional_options.availability : opt.availability;
        return { flow_id: fid, type: 'form', step_id: opt.template_type, data_schema: [fld('state', opt.state), fld('unit_of_measurement', opt.unit_of_measurement), fld('device_class', opt.device_class), fld('state_class', opt.state_class), fld('device_id', opt.device_id), { name: 'additional_options', type: 'expandable', schema: [fld('availability', avail)] }] };
      }
      // another helper set up in Settings (a group, min/max ...): one form, its options as the suggested values
      const hlp = (this.helperEntries || []).find((e) => e.entry_id === h);
      if (hlp) {
        this._hlpFlows = this._hlpFlows || {};
        const fid = 'hlpopt_' + crypto.randomBytes(4).toString('hex');
        this._hlpFlows[fid] = hlp;
        return { flow_id: fid, type: 'form', step_id: 'init', data_schema: Object.entries(hlp.options || {}).map(([name, v]) => ({ name, description: { suggested_value: clone(v) } })) };
      }
      return { flow_id: 'fakeflow', type: 'form', step_id: 'init' };
    }
    if ((m = p.match(/^config\/config_entries\/options\/flow\/(hlpopt_[a-f0-9]+)$/))) {
      const entry = (this._hlpFlows || {})[m[1]];
      if (!entry) throw new HAError('unknown_flow', 'Flow not found');
      delete this._hlpFlows[m[1]];
      if (method === 'DELETE') return { message: null };
      entry.options = Object.assign({}, entry.options, clone(body || {}));
      return { type: 'create_entry' };
    }
    if ((m = p.match(/^config\/config_entries\/options\/flow\/(tplopt_[a-f0-9]+)$/)) && method === 'POST') {
      const entry = (this._tplOptFlows || {})[m[1]];
      if (!entry) throw new HAError('unknown_flow', 'Flow not found');
      // (0.36.8) as Home Assistant: the answers are checked against the form, and a key it doesn't have is refused
      // (data_entry_flow.py: data_schema(user_input), answered 400)
      const extra = Object.keys(body || {}).filter((k) => !TPL_OPT_FIELDS.has(k));
      if (extra.length) throw new HAError('invalid_data', `extra keys not allowed @ data['${extra[0]}']`);
      Object.assign(entry.options, clone(body || {}));
      const ent = [...this.entities.values()].find((e) => e.config_entry_id === entry.entry_id);
      if (ent && this.sources[ent.entity_id]) {
        const s = this.sources[ent.entity_id];
        if (body && body.state != null) { s.rule.state = body.state; s.templates.state = body.state; }
        const av = body && body.additional_options && body.additional_options.availability;
        if (av != null) { s.rule.availability = av; s.templates.availability = av; }
      }
      delete this._tplOptFlows[m[1]];
      return { type: 'create_entry' };
    }
    // new options apply in place and open boards are told the mode (__init__.py, the options update listener)
    if (p === 'config/config_entries/options/flow/fakeflow' && method === 'DELETE') return { message: null };
    if (p === 'config/config_entries/options/flow/fakeflow' && method === 'POST') return { type: 'create_entry' };
    return this._unknown(`${method} ${p}`);
  }

  async _helper(domain, op, m) {
    const lists = this.helperLists = this.helperLists || clone(snapshot().helperLists || {});
    const list = (lists[domain] = lists[domain] || []);
    if (op === 'create') {
      const f = Object.assign({}, m); delete f.type; delete f.id;
      let oid = slug(f.name), n = 2; while (this.states.has(domain + '.' + oid)) oid = slug(f.name) + '_' + n++;
      const item = Object.assign({ id: oid }, f);
      list.push(item);
      const eid = domain + '.' + oid;
      const initial = { input_boolean: f.initial ? 'on' : 'off', counter: String(f.initial || 0), timer: 'idle', input_number: String(f.initial != null ? f.initial : f.min || 0), input_text: f.initial || '', input_select: (f.options || [])[0] || 'unknown', input_button: 'unknown', input_datetime: 'unknown', schedule: 'off' }[domain];
      this.entities.set(eid, { entity_id: eid, unique_id: oid, platform: domain, name: null, original_name: f.name, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: f.icon || null, id: crypto.randomBytes(16).toString('hex'), has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: this._now() / 1000, modified_at: this._now() / 1000 });
      await this.emit('entity_registry_updated', { action: 'create', entity_id: eid });
      // the attributes Home Assistant gives a number's or a date/time's state (0.32.0: a setting's control reads them)
      const more = domain === 'input_number' ? { initial: f.initial != null ? f.initial : null, min: f.min, max: f.max, step: f.step, mode: f.mode || 'slider', unit_of_measurement: f.unit_of_measurement }
        : domain === 'input_datetime' ? { has_date: !!f.has_date, has_time: !!f.has_time, editable: true } : {};
      Object.keys(more).forEach((k) => { if (more[k] === undefined) delete more[k]; });
      await this.setState(eid, domain === 'input_number' ? (+initial).toFixed(1) : initial, Object.assign({ friendly_name: f.name, editable: true }, more));
      return item;
    }
    const id = m[domain + '_id'], it = list.find((x) => x.id === id);
    if (!it) throw new HAError('not_found', 'Unable to find ' + domain + '_id ' + id);
    if (op === 'update') { Object.assign(it, m); delete it.type; delete it[domain + '_id']; return it; }
    list.splice(list.indexOf(it), 1);
    this.entities.delete(domain + '.' + id); await this.removeState(domain + '.' + id);
    return null;
  }
  async _automationSaved(id) {
    const cfg = this.autos[id];
    let eid = [...this.states.values()].find((s) => s.entity_id.startsWith('automation.') && s.attributes.id === id);
    // a new one is named after its alias, as Home Assistant does: _2, _3 … when that's taken
    if (eid) eid = eid.entity_id;
    else { const base = 'automation.' + slug(cfg.alias || id); eid = base; for (let n = 2; this.states.has(eid) || this.entities.has(eid); n++) eid = base + '_' + n; }
    const old = this.states.get(eid);
    this.states.set(eid, { entity_id: eid, state: old ? old.state : 'on', attributes: { id, last_triggered: old ? old.attributes.last_triggered : null, mode: cfg.mode || 'single', current: 0, friendly_name: cfg.alias || id }, last_changed: this._iso(), last_reported: this._iso(), last_updated: this._iso(), context: { id: 'x', parent_id: null, user_id: null } });
    if (!this.entities.has(eid)) this.entities.set(eid, { entity_id: eid, unique_id: id, platform: 'automation', name: null, original_name: cfg.alias || id, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: crypto.randomBytes(16).toString('hex'), has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: this._now() / 1000, modified_at: this._now() / 1000 });
    delete this.autoByEntity[eid];
    await this.push();
    await this.emit('automation_reloaded', {});
  }
  async _automationGone(id) {
    const s = [...this.states.values()].find((x) => x.entity_id.startsWith('automation.') && x.attributes.id === id);
    // (its config goes with it: Home Assistant answers automation/config for nothing that isn't there)
    if (s) { this.states.delete(s.entity_id); this.entities.delete(s.entity_id); delete this.autoByEntity[s.entity_id]; }
    await this.push();
    await this.emit('automation_reloaded', {});
  }
  async _scriptSaved(oid) {
    const cfg = this.scripts[oid], eid = 'script.' + oid, old = this.states.get(eid);
    this.states.set(eid, { entity_id: eid, state: old ? old.state : 'off', attributes: { last_triggered: old ? old.attributes.last_triggered : null, mode: cfg.mode || 'single', current: 0, friendly_name: cfg.alias || oid }, last_changed: this._iso(), last_reported: this._iso(), last_updated: this._iso(), context: { id: 'x', parent_id: null, user_id: null } });
    if (!this.entities.has(eid)) this.entities.set(eid, { entity_id: eid, unique_id: oid, platform: 'script', name: null, original_name: cfg.alias || oid, labels: [], categories: {}, area_id: null, device_id: null, disabled_by: null, hidden_by: null, entity_category: null, icon: null, id: crypto.randomBytes(16).toString('hex'), has_entity_name: false, options: {}, config_entry_id: null, translation_key: null, created_at: this._now() / 1000, modified_at: this._now() / 1000 });
    await this.push();
    await this.emit('call_service', { domain: 'script', service: 'reload', service_data: {} });
  }
  async _sceneSaved(id) {
    const cfg = (this.sceneCfgs || {})[id];
    const s = [...this.states.values()].find((x) => x.entity_id.startsWith('scene.') && x.attributes && String(x.attributes.id) === String(id));
    if (s && cfg && cfg.name) {
      s.attributes = Object.assign({}, s.attributes, { friendly_name: cfg.name });
      s.last_updated = this._iso();
      await this.push();
    }
    await this.emit('scene_reloaded', {});
  }

  async service(domain, service, data, target) {
    const ids = [].concat((target && target.entity_id) || (data && data.entity_id) || []);
    const set = async (state) => { for (const id of ids) if (this.states.has(id)) await this.setState(id, state); };
    if (domain === 'automation' || domain === 'input_boolean' || domain === 'switch' || domain === 'light') {
      if (service === 'turn_on') await set('on');
      else if (service === 'turn_off') await set('off');
      else if (service === 'toggle') for (const id of ids) if (this.states.has(id)) await this.setState(id, this.states.get(id).state === 'on' ? 'off' : 'on');
    } else if (domain === 'cover') {
      if (service === 'open_cover') await set('open'); else if (service === 'close_cover') await set('closed');
    } else if (domain === 'input_number' && service === 'set_value') {
      // Home Assistant keeps an input_number's value as a float ("10.0")
      for (const id of ids) if (this.states.has(id)) await this.setState(id, String(Number.isInteger(+data.value) ? (+data.value).toFixed(1) : +data.value), this.states.get(id).attributes);
    } else if (domain === 'input_datetime' && service === 'set_datetime' && data.time) {
      const tm = String(data.time).split(':').map((x) => x.padStart(2, '0'));
      for (const id of ids) if (this.states.has(id)) await this.setState(id, [tm[0], tm[1], tm[2] || '00'].join(':'), this.states.get(id).attributes);
    }
    await this.emit('call_service', { domain, service, service_data: Object.assign({}, data || {}, target || {}) });
    return { context: { id: 'x' }, response: null };
  }
}
const meta = (v) => { const o = clone(v); delete o.snapshot; return o; };
FakeHA.defaults = { jitter: null };
const JITTER_MS = +(process.env.FB_JITTER_MS || 120);
// a small seeded random number generator (mulberry32 on a hash of the seed): the same seed, the same delays
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Runs in the page: the hass object the board is given, its connection, and the way the fake reaches it.
const PAGE_SIDE = `(() => {
  // only the page itself (0.36.11): an init script runs in every frame, so the drawer's frame of Home Assistant's
  // editor (an empty page here) started a second board that talked to the same fake
  if (window.top !== window) return;
  const subs = new Map(); let sid = 0, view = null;
  const call = (kind, m) => window.__fbHA({ kind, m }).then((r) => (r.ok ? r.result : Promise.reject(r.error)));
  const conn = {
    subscribeMessage: async (cb, msg) => { const id = ++sid; subs.set(id, cb); await call('sub', { sid: id, msg }); return async () => { subs.delete(id); await call('unsub', { sid: id }).catch(() => {}); }; },
    subscribeEvents: (cb, type) => conn.subscribeMessage(cb, type ? { type: 'subscribe_events', event_type: type } : { type: 'subscribe_events' }),
    sendMessagePromise: (m) => call('ws', m),
    // as Home Assistant's connection: 'ready' each time it comes back after it was lost (window.__fbReconnect)
    addEventListener: (t, cb) => { if (!on.has(t)) on.set(t, new Set()); on.get(t).add(cb); },
    removeEventListener: (t, cb) => { if (on.has(t)) on.get(t).delete(cb); },
  };
  const on = new Map();
  // the connection lost and back: its subscriptions carry on, but what was sent meanwhile never came
  window.__fbReconnect = () => { [...(on.get('ready') || [])].forEach((cb) => cb(conn)); };
  window.__fbConnListeners = () => [...on.values()].reduce((n, x) => n + x.size, 0);
  const make = () => ({
    states: view.states, user: view.user, themes: { darkMode: view.dark, themes: {}, default_theme: 'default' }, selectedTheme: null,
    language: 'en', // (24-hour, so a time in a check reads as a config has it; 0.39.0b8's own test has the other)
    locale: { language: 'en', number_format: 'language', time_format: window.__fbHours || '24' }, config: view.config, services: view.services,
    panels: { functions: view.panel }, connected: true, auth: { external: null, data: { hassUrl: location.origin } },
    callWS: (m) => call('ws', m), callApi: (method, path, body) => call('api', { method, path, body }),
    callService: (domain, service, data, target) => call('svc', { domain, service, data, target }),
    formatEntityState: (st, state) => (state !== undefined ? String(state) : st.state),
    connection: conn,
  });
  if (!customElements.get('ha-icon')) {
    customElements.define('ha-icon', class extends HTMLElement {
      connectedCallback() {
        if (this.shadowRoot) return;
        const r = this.attachShadow({ mode: 'open' });
        // (0.39.0b10) drawn a moment after it is put in, as Home Assistant's own is: what the board measures at once, it measures without it
        Promise.resolve().then(() => { r.innerHTML = '<style>:host{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;fill:currentColor;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}svg{width:100%;height:100%}</style><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'; });
      }
    });
  }
  window.__fbBoot = (v) => {
    view = v;
    const root = document.documentElement;
    Object.entries(v.theme || {}).forEach(([k, x]) => root.style.setProperty(k, x));
    root.style.background = (v.theme || {})['--primary-background-color'] || (v.dark ? '#111111' : '#fafafa');
    const ha = document.querySelector('home-assistant'); if (ha) ha.hass = make();
  };
  window.__fbAttach = () => {
    const el = document.createElement('functions-board');
    el.panel = view.panel; el.narrow = false; el.route = routeNow();
    el.hass = make();
    document.body.appendChild(el);
  };
  // (0.37.0) the panel's route follows the address, as Home Assistant's own panel resolver hands it on: what comes
  // after the panel's prefix, again whenever the address changes (the board's own pushes, Back and Forward)
  const routeNow = () => ({ prefix: '/functions', path: location.pathname.indexOf('/functions') === 0 ? location.pathname.slice('/functions'.length) : '' });
  const follow = () => { const el = document.querySelector('functions-board'); if (el && location.pathname.indexOf('/functions') === 0) el.route = routeNow(); };
  window.addEventListener('location-changed', follow);
  window.addEventListener('popstate', follow);
  // the page starts itself, on the first load and after a reload: Home Assistant's state, then the board
  const start = async () => {
    const v = await window.__fbHA({ kind: 'view' });
    window.__fbBoot(v.result);
    await import('/fb/functions-board.js');
    await customElements.whenDefined('functions-board');
    window.__fbAttach();
    window.__fbReady = true;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  // (a change can come while a page is still loading: there's no element to hand it to yet)
  // (to the board on the page: one taken off isn't held here, so a test can see it let go)
  window.__fbPush = (x) => { if (!view) return; view = Object.assign({}, view, x); const h = make(); const ha = document.querySelector('home-assistant'); if (ha) ha.hass = h; const el = document.querySelector('functions-board'); if (el) el.hass = h; };
  window.__fbDeliver = (id, m) => { const cb = subs.get(id); if (cb) cb(m); };
})();`;

module.exports = { FakeHA, HAError, snapshot, BOARD };
