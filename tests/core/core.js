// The board's page on a real Home Assistant core (the test system's trial): the page is the one the fake serves, and what
// the fake would answer is asked of a core of the test's own (host.py) over its own websocket and API. What stays here is
// what no Home Assistant does: calls made to go wrong (faults, gates) and answers made to come late (jitter), so they work
// the same as on the fake.
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const { FakeHA, HAError } = require('../board/fake-ha');

const ROOT = path.join(__dirname, '..', '..');

// one process a test worker, kept between tests (only its first core is slow), and a new one after so many cores. Every core there was
// stayed, 15 MB and more each: four hundred in a row (the random sequences of the weekly jitter job) came to 12 GB of old cores beside the
// browsers, and GitHub's machine shut down under them five times in all. (0.39.0b16) Two things held them, both left by Home Assistant to
// its process ending: what a stopped core still had to do later, and the web server's memory of every app a page had asked something
// through. host.py's `stop` ends both. About 3 MB a test still stays, so the new process after forty stays too
const CORES = 40;
class Host {
  constructor() { this.log = []; this.cores = 0; this.begin(); }
  begin() {
    const p = this.p = spawn(path.join(ROOT, 'venv314', 'bin', 'python'), [path.join(__dirname, 'host.py')], { cwd: ROOT }), waiting = this.waiting = new Map();
    this.n = 0;
    readline.createInterface({ input: p.stdout }).on('line', (l) => { const r = JSON.parse(l), w = waiting.get(r.id); waiting.delete(r.id); if (r.ok) w.ok(r.result); else w.no(new Error('core: ' + r.error)); });
    readline.createInterface({ input: p.stderr }).on('line', (l) => { this.log.push(l); if (this.log.length > 2000) this.log.shift(); });
    p.on('exit', (c) => { for (const w of waiting.values()) w.no(new Error(`the core's process ended (${c}): ${this.log.slice(-8).join(' | ')}`)); });
  }
  ask(what, args = {}) {
    if (what === 'open' && this.cores++ && (this.cores - 1) % CORES === 0) { this.stop(); this.begin(); }
    return new Promise((ok, no) => { const id = ++this.n; this.waiting.set(id, { ok, no }); this.p.stdin.write(JSON.stringify({ id, do: what, with: args }) + '\n'); });
  }
  stop() { this.p.stdin.end(); }
}

// one signed-in connection to a core
class Conn {
  constructor(url, token) { this.url = url; this.token = token; this.n = 0; this.calls = new Map(); this.subs = new Map(); }
  open() {
    return new Promise((ok, no) => {
      const s = this.s = new WebSocket(this.url.replace('http', 'ws') + '/api/websocket');
      s.onerror = () => no(new Error('no connection to the core'));
      s.onmessage = (e) => {
        for (const m of [].concat(JSON.parse(e.data))) {
          if (m.type === 'auth_required') s.send(JSON.stringify({ type: 'auth', access_token: this.token }));
          else if (m.type === 'auth_ok') ok(this);
          else if (m.type === 'auth_invalid') no(new Error('the core took no token'));
          else if (m.type === 'event') { const f = this.subs.get(m.id); if (f) f(m.event); }
          else if (m.type === 'result' || m.type === 'pong') { const c = this.calls.get(m.id); this.calls.delete(m.id); if (c) { if (m.success !== false) c.ok(m.result); else c.no(new HAError(m.error.code, m.error.message)); } }
        }
      };
      s.onclose = () => { for (const c of this.calls.values()) c.no(new HAError(3, 'connection lost')); this.calls.clear(); };
    });
  }
  ask(msg, on) { return new Promise((ok, no) => { const id = ++this.n; if (on) this.subs.set(id, on); this.calls.set(id, { ok: (r) => ok(on ? { id, result: r } : r), no }); this.s.send(JSON.stringify({ ...msg, id })); }); }
  close() { this.s.close(); }
}

// the page's own waits (a redraw a moment after a change, a save a moment after an edit) kept by when they are due, so that
// catching up runs them now, in the order they would have come, instead of a test waiting for them. A wait of SOON or less
// is the board catching up; a longer one is a message left to be read or a look now and then, and keeps its real time.
// (0.39.0b11) So does what waits for the person: with a field in hand, another device's change is put off and looked at again until the
// field is let go of (_onShared, the wait "remote"). Run as catching up, it never ended: a dialog open, and "the board didn't settle".
const SOON = 2000;
const WAITS = `(() => {
  const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window), waits = new Map();
  window.setTimeout = (fn, ms, ...a) => { const run = () => { waits.delete(id); fn(...a); }, id = set(run, ms); waits.set(id, { run, ms: ms || 0, due: performance.now() + (ms || 0) }); return id; };
  window.clearTimeout = (id) => { waits.delete(id); clear(id); };
  window.__fbWaits = (ms) => [...waits.values()].filter((w) => w.ms === ms).length;
  window.__fbCatchUp = async (upto = ${SOON}) => {
    let n = 0; const b = document.querySelector('functions-board');
    const inHand = () => { const at = b && b.shadowRoot && b.shadowRoot.activeElement, w = at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) && b._clock._w.get('remote'); return w ? w.id : null; };
    const ready = () => { const not = inHand(); return [...waits].filter(([id, w]) => w.ms <= upto && id !== not).sort((a, b) => a[1].due - b[1].due); };
    for (let l; (l = ready()).length && n < 50; n++) { const [id, w] = l[0]; clear(id); w.run(); await null; }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return n + ready().length;
  };
})()`;

class Core extends FakeHA {
  static async start(host, spec) {
    const c = new Core();
    // (what the fake keeps in its own memory, a core has: these are asked of it instead)
    for (const k of Object.keys(c)) if (Object.prototype.hasOwnProperty.call(Core.prototype, k)) delete c[k];
    c.host = host; c.spec = spec;
    Object.assign(c, await host.ask('open', { files: spec.files, entities: spec.entities }));
    c.inflight = 0; c.asked = 0; c.held = 0;
    await c.connect();
    // the home's functions: a label on each piece, and the board's list, all through Home Assistant's own commands
    c.labelOf = {}; const has = {};
    for (const [name, ids] of Object.entries(spec.functions)) {
      const label = c.labelOf[name] = (await c.conn.ask({ type: 'config/label_registry/create', name })).label_id;
      for (const id of ids) (has[id] = has[id] || []).push(label);
    }
    await Promise.all(Object.entries(has).map(([entity_id, labels]) => c.conn.ask({ type: 'config/entity_registry/update', entity_id, labels })));
    const at = await c.conn.ask({ type: 'functions_board/get' });
    await c.conn.ask({ type: 'functions_board/set_functions', functions: Object.values(c.labelOf), rev: at.fn_rev, client: 'home' });
    return c;
  }
  async connect() {
    this.conn = await new Conn(this.url, this.token).open();
    // the states, kept up as Home Assistant's own frontend keeps them, and handed to every open page
    this.states = new Map();
    await this.conn.ask({ type: 'subscribe_events', event_type: 'state_changed' }, (e) => {
      if (e.data.new_state) this.states.set(e.data.entity_id, e.data.new_state); else this.states.delete(e.data.entity_id);
      if (!this.due) this.due = new Promise((r) => setImmediate(() => { this.due = null; this.push().then(r, r); }));
    });
    for (const s of await this.conn.ask({ type: 'get_states' })) this.states.set(s.entity_id, s);
    this.config = await this.conn.ask({ type: 'get_config' }); this.services = await this.conn.ask({ type: 'get_services' });
    this.panel = (await this.conn.ask({ type: 'get_panels' })).functions;
  }
  // no board is open any more: what one of them would do by itself, nobody does
  async noBoards() { for (const p of [...this.pages]) await p.context().close(); await this.settled(); }
  // Home Assistant stopped and started again on what it has on the disk. cut: the power went, so its own record of what was
  // on and off is the one it last wrote by itself (it does every 15 minutes). The board's pages are closed first: a page
  // left open over it is another matter
  async restart({ cut = false } = {}) {
    await this.settled();
    await this.noBoards();
    this.conn.close();
    Object.assign(this, await this.host.ask('restart', { cut }));
    await this.connect();
    await this.settled(); await this.later(1);
  }
  // Home Assistant's own record of what is on and off, written now (it writes it every 15 minutes, and as it stops)
  async recorded() { await this.settled(); await this.host.ask('record'); }
  // how much of the Home Assistants that were stopped here is still to happen (none: each went as its process ending takes it)
  stopped() { return this.host.ask('stopped'); }
  // how many Home Assistants there are in the tests' process (two at most: the one in use, and one it still points at itself)
  cores() { return this.host.ask('cores'); }
  // the page's files from the address this Home Assistant gives them, so what these suites open is what a browser is sent:
  // the page and its worker as one file each (joined.py)
  async _file(rel) {
    const conf = this.panel.config, at = (conf._panel_custom || conf).module_url.replace(/[^/]+$/, '');
    return (await fetch(this.url + at + rel)).text();
  }
  owner() { return { id: this.user.id, name: this.user.name, is_admin: true, is_owner: true, credentials: [], mfa_modules: [] }; }
  open(browser, opts = {}) { return super.open(browser, { ...opts, init: WAITS + ';' + (opts.init || '') }); }
  view(dark) { return { ...super.view(dark), states: Object.fromEntries(this.states), config: this.config, services: this.services, panel: this.panel }; }

  // ---- what the page asks, asked of the core
  async _handle(page, req) {
    this.inflight++; this.asked++;
    try {
      if (req.kind === 'sub') {
        const { sid, msg } = req.m;
        this.calls.push({ kind: 'sub', type: msg.type, msg });
        const { id, result } = await this.conn.ask(msg, (ev) => this._toPage(page, () => page.evaluate(([s, m]) => window.__fbDeliver(s, m), [sid, ev])));
        this.subs.set(`${this.pageIds.get(page)}:${sid}`, { page, sid, msg, id });
        return result;
      }
      if (req.kind === 'unsub') {
        const k = `${this.pageIds.get(page)}:${req.m.sid}`, s = this.subs.get(k); this.subs.delete(k);
        if (s) { this.conn.subs.delete(s.id); await this.conn.ask({ type: 'unsubscribe_events', subscription: s.id }).catch(() => {}); }
        return null;
      }
      return await super._handle(page, req);
    } finally { this.inflight--; }
  }
  // (an answer made to come late is still on its way)
  async _lag() { this.inflight++; try { await super._lag(); } finally { this.inflight--; } }
  ws(m) { return this.conn.ask(m); }
  service(domain, service, data, target) { return this.conn.ask({ type: 'call_service', domain, service, service_data: data || {}, ...(target ? { target } : {}) }); }
  async api(method, p, body) {
    const r = await fetch(`${this.url}/api/${p}`, { method, headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body) });
    const text = await r.text(); let out = text;
    try { out = JSON.parse(text); } catch (e) { /* an answer that is only words */ }
    if (!r.ok) throw new HAError(r.status === 404 ? 'not_found' : 'api_' + r.status, (out && out.message) || text || String(r.status));
    return out;
  }

  // ---- what a test does to the home, apart from the page: done, and the page has caught up. `meanwhile` is the same with
  // nobody waiting for it, for what happens in the middle of something else
  async act(...a) { await this.meanwhile(...a); await this.settled(); }
  meanwhile(domain, service, entity_id, data = {}) { return this.host.ask('act', { domain, service, data, target: entity_id ? { entity_id } : null }); }
  async report(entity_id, state, attributes) { await this.host.ask('state', { entity_id, state, attributes }); await this.settled(); }
  // the home moved to another time zone: Home Assistant's frontend reads its configuration again, and hands it to every page that is open
  async zone(tz) {
    await this.conn.ask({ type: 'config/core/update', time_zone: tz });
    this.config = await this.conn.ask({ type: 'get_config' });
    await this.push();
    await this.settled();
  }
  // a helper made of settings pages, as somebody makes one under Settings: its form's answers one after the other; put into a function. How one is now
  async helperOf(domain, answers, entity_id, fn) {
    let f = await this.api('POST', 'config/config_entries/flow', { handler: domain });
    f = await this.api('POST', `config/config_entries/flow/${f.flow_id}`, { next_step_id: answers[0] });
    for (const a of answers.slice(1)) f = await this.api('POST', `config/config_entries/flow/${f.flow_id}`, a);
    if (f.type !== 'create_entry') throw new Error('the helper was not made: ' + JSON.stringify(f));
    await this.settled();
    await this.conn.ask({ type: 'config/entity_registry/update', entity_id, labels: [this.labelOf[fn]] }); await this.settled();
  }
  async stateOf(entity_id) { return (await this.conn.ask({ type: 'get_states' })).find((s) => s.entity_id === entity_id) || null; }
  // time gone by in Home Assistant: everything due by then, run
  async later(seconds) { await this.host.ask('later', { seconds }); await this.settled(); }
  // what Home Assistant has stored for an automation or script, and storing one as its own editor does
  // a file of the home edited by hand, and that part of Home Assistant reloaded
  async rewrite(file, text, reload) { await this.host.ask('write', { file, text }); await this.act(reload, 'reload'); }
  async stored(entity_id) { const [dom, id] = await this._stored(entity_id); return this.api('GET', `config/${dom}/config/${id}`).catch((e) => { if (e.code === 'not_found') return null; throw e; }); }
  async store(entity_id, config) { const [dom, id] = await this._stored(entity_id); await this.api('POST', `config/${dom}/config/${id}`, config); await this.settled(); }
  async erase(entity_id) { const [dom, id] = await this._stored(entity_id); await this.api('DELETE', `config/${dom}/config/${id}`); await this.settled(); }
  async make(entity_id, config) { const [dom, id] = entity_id.split('.'); await this.api('POST', `config/${dom}/config/${id}`, config); await this.settled(); }
  async _stored(entity_id) { const e = await this.entity(entity_id), [dom, id] = entity_id.split('.'); return [dom, e ? e.unique_id : id]; }
  // one kind of question answered slowly: not until go(). What waits for it isn't waited for (settled)
  // (why: and then that it couldn't be done)
  slow(type, why) {
    let go; const until = new Promise((r) => { go = r; });
    this.gates = { ...this.gates, [type]: { then: (ok, no) => { this.held++; until.then(() => { this.held--; if (why) no(new HAError('unknown_error', why)); else ok(); }); } } };
    return { go: async () => { delete this.gates[type]; go(); await this.settled(); } };
  }
  // Home Assistant goes wrong at a point (host.py names them): refuse, lose, ignore; fine(point): no more
  refuse(point, times = null) { return this.host.ask('fail', { point, how: 'refuse', times }); }
  lose(point, times = null) { return this.host.ask('fail', { point, how: 'lose', times }); }
  ignore(point, times = null) { return this.host.ask('fail', { point, how: 'ignore', times }); }
  async fine(point) { await this.host.ask('go', { point }); await this.settled(); }
  // the first time Home Assistant gets to a point it stops there until fine(point): for what happens in the middle of it
  hold(point) { return this.host.ask('fail', { point, how: 'hold', times: 1 }); }
  entity(entity_id) { return this.conn.ask({ type: 'config/entity_registry/get', entity_id }).catch((e) => { if (e.code === 'not_found') return null; throw e; }); }
  async edit(entity_id, changes) { await this.conn.ask({ type: 'config/entity_registry/update', entity_id, ...changes }); await this.settled(); }
  async labels(entity_id) { const e = await this.entity(entity_id); return e ? (await Promise.all(e.labels.map(async (l) => (await this.conn.ask({ type: 'config/label_registry/list' })).find((x) => x.label_id === l).name))).sort() : null; }
  isOn(entity_id) { const s = this.states.get(entity_id); return s ? s.state === 'on' : null; }
  async pause(fn) { return (await this.conn.ask({ type: 'functions_board/pause_state' })).functions[this.labelOf[fn]] || { paused: false, holds: [], waiting: [], pending: [] }; }
  async kept() { return (await this.conn.ask({ type: 'functions_board/kept' })).kept; }
  async snapshots() { return (await this.conn.ask({ type: 'functions_board/snapshots' })).snapshots; }
  // the waits of that many seconds the page has left
  async waits(seconds) { return (await Promise.all([...this.pages].map((p) => p.evaluate((ms) => window.__fbWaits(ms), seconds * 1000)))).reduce((a, b) => a + b, 0); }
  // how often the board has asked for something
  asks(re) { return this.calls.filter((c) => re.test(c.type || c.path || '')).length; }
  async helper(entity_id) { const [dom, id] = await this._stored(entity_id); return (await this.conn.ask({ type: dom + '/list' })).find((h) => h.id === id) || null; }
  functions() { return this.conn.ask({ type: 'functions_board/get' }).then(async (r) => { const ls = await this.conn.ask({ type: 'config/label_registry/list' }); return (r.data.functions || []).map((id) => (ls.find((l) => l.label_id === id) || { name: '(no label)' }).name); }); }
  // the function's label as it is now (made again, it has another id)
  async label(name) { const l = (await this.conn.ask({ type: 'config/label_registry/list' })).find((x) => x.name === name); return l ? l.label_id : null; }
  // everything of the home that the board can change, by name rather than id (a label made again has a new one): two of
  // these alike is "as it was"
  async picture() {
    const [labels, ents, board, checks] = await Promise.all(['config/label_registry/list', 'config/entity_registry/list', 'functions_board/get', 'functions_board/checks'].map((type) => this.conn.ask({ type })));
    // (a layout as the board and the integration compare two: how it is looked at aside, nothing and empty the same)
    const plain = (v) => Object.fromEntries(Object.entries({ dir: 'right', ...v, view: null }).filter(([, x]) => x != null && !(typeof x === 'object' && !Object.keys(x).length)));
    const name = (id) => (labels.find((l) => l.label_id === id) || { name: '?' + id }).name, by = (l) => Object.fromEntries(l.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    const cats = {}; for (const scope of ['automation', 'script', 'helpers']) for (const c of await this.conn.ask({ type: 'config/category_registry/list', scope })) cats[c.category_id] = c.name;
    const mine = ents.filter((e) => e.platform !== 'functions_board' && !/^(person|zone|sun|conversation|tts|stt|todo|update)\./.test(e.entity_id));
    const configs = await Promise.all(mine.filter((e) => /^(automation|script|scene)\./.test(e.entity_id)).map(async (e) => [e.entity_id, await this.stored(e.entity_id)]));
    const helpers = {}; for (const dom of new Set(mine.map((e) => e.entity_id.split('.')[0]).filter((d) => /^(input_|counter|timer)/.test(d)))) for (const h of await this.conn.ask({ type: dom + '/list' })) helpers[dom + '.' + h.id] = h;
    return {
      labels: labels.map((l) => [l.name, l.icon, l.color, l.description].join('|')).sort(),
      entities: by(mine.map((e) => [e.entity_id, { labels: e.labels.map(name).sort(), categories: Object.values(e.categories).map((c) => cats[c]).sort(), name: e.name, icon: e.icon, area: e.area_id, off: e.disabled_by, unique: e.unique_id }])),
      configs: by(configs), helpers,
      on: by([...this.states].filter(([id]) => id.startsWith('automation.')).map(([id, s]) => [id, s.state])),
      functions: (board.data.functions || []).map(name).sort(),
      layouts: by(Object.entries(board.data.layouts || {}).filter(([l]) => labels.some((x) => x.label_id === l)).map(([l, v]) => [name(l), plain(v)])),
      checks: by(Object.entries(checks.checks || {}).filter(([, v]) => v.length).map(([l, v]) => [name(l), v])),
    };
  }
  // a function's saved checks and rules as they are kept, and somebody else (another board, on a phone) saving one, or taking
  // one out: only that one, as every board does
  async checks(fn) { const l = await this.label(fn); return l ? (await this.conn.ask({ type: 'functions_board/checks', label: l })).checks : []; }
  async saveCheck(fn, check, at) { const label = await this.label(fn); const r = await this.conn.ask({ type: 'functions_board/change', parts: [{ op: 'check', label, id: check.id, to: check, ...(at == null ? {} : { at }) }], force: true, client: 'home' }); if (!r.done) throw new Error('not saved: ' + JSON.stringify(r)); await this.settled(); }
  async dropCheck(fn, id) { const label = await this.label(fn); await this.conn.ask({ type: 'functions_board/change', parts: [{ op: 'check', label, id, to: null }], force: true, client: 'home' }); await this.settled(); }
  async versions(fn) { return (await this.conn.ask({ type: 'functions_board/versions', label: this.labelOf[fn] })).versions; }
  version(fn, version_id) { return this.conn.ask({ type: 'functions_board/version_get', label: this.labelOf[fn], version_id }); }

  // everything set off so far is done: the core has nothing in hand, what it said has been handed to the page, the page
  // asked nothing more and has no redraw or save still to come. Asked, never guessed with a time
  // (looks: this many seconds spent looking at the page: its waits up to that long are over too)
  async settled({ max = 15000, looks = 0 } = {}) {
    if (looks) await Promise.all([...this.pages].map((p) => p.evaluate((ms) => window.__fbCatchUp(ms), looks * 1000)));
    const end = Date.now() + max;
    for (let quiet = 0; quiet < 2;) {
      if (Date.now() > end) throw new Error(`the board didn't settle in ${max} ms (${this.inflight} calls without an answer)`);
      const was = this.asked, held = await this.host.ask('settle');
      await this.conn.ask({ type: 'ping' });   // (answered after everything the core had to say before it)
      while (this.due) await this.due;
      // (an answer or a message on its way comes before any wait of the page's is over: jitter holds one back a tenth of a
      // second, and the page's second and a half was run meanwhile, so what was deleted was still there for it)
      if (!held && (this.pending || this.inflight > this.held)) { quiet = 0; await new Promise((r) => setTimeout(r, 2)); continue; }
      const more = (await Promise.all([...this.pages].map((p) => p.evaluate(() => window.__fbCatchUp())))).some(Boolean);
      quiet = !more && this.asked === was && (held || this.inflight <= this.held) && !this.pending && !this.due ? quiet + 1 : 0;
    }
  }
  async stop() { for (const p of [...this.pages]) await p.context().close().catch(() => {}); this.conn.close(); await this.host.ask('close'); }
}

module.exports = { Core, Host };
