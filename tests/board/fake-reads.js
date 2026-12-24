// What the integration tells the board, as the fake Home Assistant answers it: a function read as a version, its versions, and
// what a test puts there of the rest (fake.pauses, fake.parked, fake.parking, fake.kept, seedVersion).
//
// There is no engine here. The fake had a copy of one (planning and making versions active, pausing, deleting with a copy
// kept, putting a snapshot back), some 1,250 lines held to the integration's by hand, and tests on it proved the copy. What
// the engine does is tested on the engine: tests/core for what crosses from the page and back, tests/backend for its own
// cases. A test here of how an answer looks gives the answer (tests/board/answers.js has ones recorded from the real one).
const crypto = require('crypto');
const { canon, namesId } = require('../lib/board-lib');
const { answer } = require('./answers');

const HAError = (code, message) => Object.assign(new Error(message || code), { code });
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const CONFIG = new Set(['automation', 'script', 'scene']);
const HELPERS = new Set(['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule']);
const VALUES = new Set(['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime']);
const dom = (k) => String(k).split('.')[0];
// a version's fingerprint as versions saved before 0.38.0 have it (the integration's prints.py makes the same one)
const verPrint = (snap) => hash(canon([[...(snap.members || [])].sort(), Object.keys(snap.items || {}).sort().map((k) => [k, (snap.items[k] || {}).cfg || null])]));
const hash = (text) => { let h1 = 0x811c9dc5, h2 = 0x01000193; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + text.length.toString(16); };

class Reads {
  constructor(fake) { this.f = fake; }
  parking() { return this.f.parking || {}; }   // { a parking label's id: whose it is }, as a test puts it there
  functions() { return (this.f.store.data.functions || []).slice(); }
  ents() { return [...this.f.entities.values()]; }
  ent(id) { return this.f.entities.get(id) || null; }
  nameOf(id) { const st = this.f.states.get(id), e = this.ent(id); return (st && st.attributes && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id; }
  members(label) { return this.ents().filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(this.f.devices.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id)); }
  async ask(m) { try { return await this.f.ws(m); } catch (e) { if (e && (e.code === 'not_found' || e.code === 'unknown_command')) return null; throw e; } }
  // (0.38.0rc13: one made from a blueprint is its blueprint and inputs, as the integration reads it; Home Assistant's own
  // answer is the blueprint filled in)
  async liveCfg(d, id) { const r = await this.ask({ type: d + '/config', entity_id: id }), e = this.ent(id), own = (d === 'automation' ? this.f.autos : this.f.scripts)[e && e.unique_id]; return r && r.config ? (own && own.use_blueprint ? clone(own) : r.config) : null; }
  async stored(d, key) { if (key == null) return null; try { return await this.f.api('GET', `config/${d}/config/${encodeURIComponent(key)}`); } catch (e) { if (e && e.code === 'not_found') return null; throw e; } }
  async helper(d, id) { const list = (await this.ask({ type: d + '/list' })) || []; const x = list.find((y) => String(y.id) === String(id)); if (!x) return null; const c = Object.assign({}, x); delete c.id; return c; }
  isOn(id) { const st = this.f.states.get(id); return st && (st.state === 'on' || st.state === 'off') ? st.state === 'on' : null; }
  value(id) { const st = this.f.states.get(id); return VALUES.has(dom(id)) && st && st.state !== 'unavailable' && st.state !== 'unknown' ? st.state : null; }
  // every automation's and script's config, by its entity id
  async logic() {
    const out = [];
    for (const e of this.ents()) { const d = dom(e.entity_id); if (d === 'automation' || d === 'script') out.push({ id: e.entity_id, cfg: await this.liveCfg(d, e.entity_id) }); }
    return out;
  }
  changedBy(id, logic) { return logic.filter((x) => x.id !== id && x.cfg && namesId([x.cfg.actions, x.cfg.action, x.cfg.sequence], id)).map((x) => x.id); }
  // (0.38.0rc14: a function hidden from the board is one still, while its layout, a version or a pause of it is kept)
  functionsKept() { return this.functions().concat(Object.keys((this.f.store.data || {}).layouts || {}), Object.keys(this.f.versions || {}).filter((l) => (this.f.versions[l] || []).length), Object.keys(this.f.pauses || {})); }
  reg(e, label) { const skip = new Set(this.functionsKept().concat(label ? [label] : [], Object.keys(this.parking()))); return { name: e.name || null, icon: e.icon || null, area_id: e.area_id || null, categories: Object.assign({}, e.categories || {}), labels: (e.labels || []).filter((l) => !skip.has(l)).sort(), hidden_by: e.hidden_by || null, disabled_by: e.disabled_by || null, aliases: (e.aliases || []).slice().sort() }; }

  // ---- the function as it is now, as a version keeps it
  async now(label, logic) {
    logic = logic || await this.logic();
    const members = this.members(label), items = {};
    for (const k of members) {
      if (k.startsWith('device:')) continue;
      const d = dom(k), e = this.ent(k), name = this.nameOf(k);
      let it = null;
      if (d === 'automation' || d === 'script') {
        const cfg = await this.liveCfg(d, k);
        if (!cfg) continue;
        const id = d === 'automation' ? (cfg.id != null ? String(cfg.id) : null) : String((e && e.unique_id) || k.slice(7));
        it = { dom: d, id, name, cfg, yaml: !(id && await this.stored(d, id)) };
        if (d === 'automation' && this.isOn(k) != null) it.on = this.isOn(k);
      } else if (d === 'scene') {
        const id = e && e.platform === 'homeassistant' && e.unique_id ? String(e.unique_id) : null, cfg = await this.stored('scene', id);
        it = cfg ? { dom: d, id, name, cfg, yaml: false } : { dom: d, id, name, yaml: true };
      } else if (HELPERS.has(d)) {
        const cfg = e && e.unique_id != null ? await this.helper(d, e.unique_id) : null;
        it = cfg ? { dom: d, id: String(e.unique_id), name, cfg } : { dom: d, id: null, name, yaml: true };
      } else if (e && e.config_entry_id && (this.f.helperEntries || []).some((x) => x.entry_id === e.config_entry_id)) {
        const entry = this.f.helperEntries.find((x) => x.entry_id === e.config_entry_id);
        it = { dom: d, id: e.unique_id != null ? String(e.unique_id) : null, name, kind: 'entry', platform: e.platform, entry: { id: entry.entry_id, domain: entry.domain, title: entry.title }, cfg: clone(entry.options || {}) };
      }
      if (!it) continue;
      if (e) it.reg = this.reg(e, label);
      if (VALUES.has(d) && it.kind !== 'entry' && this.value(k) != null && !this.changedBy(k, logic).length) it.value = this.value(k);
      items[k] = it;
    }
    const devices = {};
    members.filter((k) => k.startsWith('device:')).forEach((k) => { const dv = this.f.devices.find((x) => x.id === k.slice(7)); if (dv) devices[dv.id] = { name: dv.name_by_user || dv.name || '', model: dv.model || '', manufacturer: dv.manufacturer || '' }; });
    JSON.stringify(Object.values(items).map((it) => it.cfg || null)).replace(/"device_id":"([0-9a-f]{32})"/g, (x, id) => { const dv = this.f.devices.find((y) => y.id === id); if (dv) devices[id] = { name: dv.name_by_user || dv.name || '', model: dv.model || '', manufacturer: dv.manufacturer || '' }; return x; });
    const L = clone((this.f.store.data.layouts || {})[label] || null);
    // (as the integration, rc9: Pause is live, never part of a version)
    if (L) ['view', 'paused', 'pausedIds', 'holds', 'holdTokens'].forEach((k) => delete L[k]);
    const snap = { fmt: 2, inputs: 1, members, items, devices, layout: L, checks: clone(this.f.checks[label] || []), prints: { nodered: null, flows: [] } };
    return snap;
  }
  prints(snap) {
    const items = snap.items || {}, keys = Object.keys(items).sort(), members = [...(snap.members || [])].sort();
    return { 1: verPrint({ members: snap.members, items: Object.fromEntries(keys.filter((k) => (items[k].dom === 'automation' || items[k].dom === 'script' || HELPERS.has(items[k].dom)) && items[k].kind !== 'entry').map((k) => [k, items[k]])) }),
      2: '2' + hash(canon([members, keys.map((k) => [k, items[k].cfg || null]), keys.filter((k) => 'value' in items[k]).map((k) => [k, items[k].value]), keys.filter((k) => items[k].reg).map((k) => [k, items[k].reg])])) };
  }
  printFor(prints, v) { return prints[(v.fmt || 1) >= 2 ? 2 : 1]; }
  layoutKey(L, keys) { const c = Object.assign({}, L || {}); ['view', 'dismissed', 'checks', 'paused', 'pausedIds', 'holds'].forEach((k) => delete c[k]); if (keys) { const has = new Set(keys); c.nodes = Object.fromEntries(Object.entries(c.nodes || {}).filter(([k]) => has.has(k) || k.startsWith('tool:'))); c.builders = Object.fromEntries(Object.entries(c.builders || {}).filter(([k]) => has.has(k))); } if (!c.dir) c.dir = 'right'; Object.keys(c).forEach((k) => { const x = c[k]; if (x == null || (Array.isArray(x) ? !x.length : typeof x === 'object' && !Object.keys(x).length)) delete c[k]; }); return canon(c); }
  resolve(label, now, keys) {
    const vs = this.f.versions[label] || [], made = (this.f.vactive || {})[label] || null, prints = this.prints(now);
    const from = made && vs.find((v) => v.id === made.id) || null;
    const cands = from && (from.print === this.printFor(prints, from) || Object.values(prints).includes(made.print)) ? [from] : [];
    vs.slice().reverse().forEach((v) => { if (v.print && v.print === this.printFor(prints, v) && !cands.includes(v)) cands.push(v); });
    const active = cands.find((v) => this.layoutKey((v.snapshot || {}).layout, keys) === this.layoutKey(now.layout, keys)) || null;
    return { prints, active, made, wiring: cands[0] || null };
  }
  meta(v) { const o = clone(v); delete o.snapshot; return o; }
  // a version saved by a person: what a test of the board needs to have one to show
  async save(label, name, desc, client) {
    const snap = await this.now(label), vs = (this.f.versions[label] = this.f.versions[label] || []);
    const v = { id: crypto.randomBytes(16).toString('hex'), name, desc: desc || '', at: this.f._now(), by: this.f.owner().name, size: Buffer.byteLength(JSON.stringify(snap)), auto: false, print: this.prints(snap)[2], fmt: 2, n: null, before: null, snapshot: snap };
    vs.push(v);
    (this.f.vactive = this.f.vactive || {})[label] = { id: v.id, print: v.print };
    await this.f.notifyStore({ what: 'versions', label, client: client || '' });
    return this.meta(v);
  }
}

// the integration's answers that only read, and what a test put there for the rest of what the board shows
async function reads(fake, m) {
  const E = fake._reads, t = m.type.replace(/^functions_board\//, '');
  fake._admin();
  switch (t) {
    case 'version_now': { const snap = await E.now(m.label), r = E.resolve(m.label, snap, m.keys); return { snapshot: snap, prints: r.prints, versions: (fake.versions[m.label] || []).map((v) => E.meta(v)), made: r.made, active: r.active ? r.active.id : null, wiring: r.wiring ? r.wiring.id : null, fn: { extra: 'park' } }; }
    case 'version_save': return E.save(m.label, m.name, m.desc, m.client);
    case 'pause_state': return { functions: fake.pauses || {} };
    case 'parked': return { parked: fake.parked || [], parking: E.parking() };
    case 'kept': return { kept: (fake.kept || []).filter((r) => m.label == null || r.label === m.label), room: { count: (fake.kept || []).length, bytes: 0, max_count: 500, max_bytes: 10000000 } };
    case 'kept_get': { const r = (fake.kept || []).find((x) => x.id === m.kept_id); if (!r) throw HAError('not_found', 'No such copy'); return r; }
    // a plan to look at (nothing here carries one out): the one recorded, for the version or snapshot asked about
    case 'version_plan': { const v = (fake.versions[m.label] || []).find((x) => x.id === m.version_id); if (!v) throw HAError('not_found', 'No such version'); return answer('version_plan', { version: { id: v.id, name: v.name, at: v.at, fmt: v.fmt, auto: v.auto, n: v.n, before: v.before } }); }
    case 'snapshot_plan': return answer('snapshot_plan');
    default: throw HAError('unknown_command', `the fake Home Assistant has no engine to answer ${m.type}: a test of what it does belongs in tests/core; one of how an answer is shown gives it, fake.answers['${m.type}']`);
  }
}

module.exports = { reads, Reads };
