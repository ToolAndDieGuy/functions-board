// The integration's engine as the fake Home Assistant answers for it (0.38.0).
//
// Since 0.38.0 the integration reads a function as a version itself, plans and makes it active (reader.py, switching.py,
// engine.py), and the board asks it to. The rules are held on Home Assistant's own code (tests/backend/test_switching.py,
// test_engine.py); this is only what a fake needs so the board's screens can be shown and clicked through: the same
// commands, answers of the same shape (tests/e2e/contract.test.js holds them to the real integration's), and changes
// made in the fake's own home through the fake's own ways (its config store, registries, helpers and actions), so
// the board hears them as it would hear the real thing.
//
// It is deliberately simple: a saved piece is the entity with its unique id (else its entity id), "shared" is another
// function's label or an automation or script outside the function that names it, and reading back is planning
// again. A test that needs the engine to answer something else says so: fake.engine = { now(snapshot, label),
// plan(plan, m), apply(result, m), fail: { '<entity id>': '<code>' } }.
const crypto = require('crypto');
const { canon, namesId } = require('../lib/board-lib');

const HAError = (code, message) => Object.assign(new Error(message || code), { code });
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const CONFIG = new Set(['automation', 'script', 'scene']);
const HELPERS = new Set(['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime', 'input_button', 'counter', 'timer', 'schedule']);
const VALUES = new Set(['input_boolean', 'input_number', 'input_text', 'input_select', 'input_datetime']);
const EXTRA = ['park', 'leave', 'delete'];
const dom = (k) => String(k).split('.')[0];
// a version's fingerprint as versions saved before 0.38.0 have it (the integration's prints.py makes the same one)
const verPrint = (snap) => hash(canon([[...(snap.members || [])].sort(), Object.keys(snap.items || {}).sort().map((k) => [k, (snap.items[k] || {}).cfg || null])]));
const hash = (text) => { let h1 = 0x811c9dc5, h2 = 0x01000193; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + text.length.toString(16); };

class Engine {
  constructor(fake) { this.f = fake; }
  // a write as the board's own would reach the fake (fake._handle): a test's faults and gates, and its count of calls
  call(kind, m) { return this.f._handle(null, { kind, m }); }
  get fn() { return (this.f.vfn = this.f.vfn || {}); }
  fnOf(label) { return Object.assign({ extra: 'park' }, this.fn[label] || {}); }
  parking() { return Object.fromEntries(Object.entries(this.fn).filter(([, v]) => v.park).map(([l, v]) => [v.park, l])); }
  functions() { return (this.f.store.data.functions || []).slice(); }
  ents() { return [...this.f.entities.values()]; }
  ent(id) { return this.f.entities.get(id) || null; }
  has(id) { return this.f.states.has(id) || this.f.entities.has(id); }
  nameOf(id) { const st = this.f.states.get(id), e = this.ent(id); return (st && st.attributes && st.attributes.friendly_name) || (e && (e.name || e.original_name)) || id; }
  members(label) { return this.ents().filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(this.f.devices.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id)); }
  async ask(m) { try { return await this.f.ws(m); } catch (e) { if (e && (e.code === 'not_found' || e.code === 'unknown_command')) return null; throw e; } }
  async liveCfg(d, id) { const r = await this.ask({ type: d + '/config', entity_id: id }); return r && r.config ? r.config : null; }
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
  usedBy(id, logic, skip) { return logic.filter((x) => x.id !== id && !skip.has(x.id) && x.cfg && namesId(x.cfg, id)).map((x) => x.id); }
  reg(e) { const skip = new Set(this.functions().concat(Object.keys(this.parking()))); return { name: e.name || null, icon: e.icon || null, area_id: e.area_id || null, categories: Object.assign({}, e.categories || {}), labels: (e.labels || []).filter((l) => !skip.has(l)).sort(), hidden_by: e.hidden_by || null, disabled_by: e.disabled_by || null, aliases: (e.aliases || []).slice().sort() }; }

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
      if (e) it.reg = this.reg(e);
      if (VALUES.has(d) && it.kind !== 'entry' && this.value(k) != null && !this.changedBy(k, logic).length) it.value = this.value(k);
      items[k] = it;
    }
    const devices = {};
    members.filter((k) => k.startsWith('device:')).forEach((k) => { const dv = this.f.devices.find((x) => x.id === k.slice(7)); if (dv) devices[dv.id] = { name: dv.name_by_user || dv.name || '', model: dv.model || '', manufacturer: dv.manufacturer || '' }; });
    JSON.stringify(Object.values(items).map((it) => it.cfg || null)).replace(/"device_id":"([0-9a-f]{32})"/g, (x, id) => { const dv = this.f.devices.find((y) => y.id === id); if (dv) devices[id] = { name: dv.name_by_user || dv.name || '', model: dv.model || '', manufacturer: dv.manufacturer || '' }; return x; });
    const L = clone((this.f.store.data.layouts || {})[label] || null);
    // (as the integration, rc9: Pause is live, never part of a version)
    if (L) ['view', 'paused', 'pausedIds', 'holds'].forEach((k) => delete L[k]);
    const snap = { fmt: 2, members, items, devices, layout: L, checks: clone(this.f.checks[label] || []), prints: { nodered: null, flows: [] } };
    return this.f.engine && this.f.engine.now ? this.f.engine.now(snap, label) || snap : snap;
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
  async save(label, name, desc, o = {}) {
    const snap = await this.now(label), vs = (this.f.versions[label] = this.f.versions[label] || []);
    while (o.auto && vs.length >= 50 && vs.some((v) => v.auto)) vs.splice(vs.findIndex((v) => v.auto), 1);
    // (rc5, A2) a name a person gives is one of a kind in its function, as the integration's store holds it
    const key = (x) => String(x || '').trim().toLowerCase();
    if (!o.auto && vs.some((v) => key(v.name) === key(name))) throw HAError('name_taken', `This function has a version named "${String(name).trim()}" already: give this one another name, or delete that one first`);
    if (vs.length >= 50) throw HAError('too_many', 'A function can keep at most 50 versions');
    const v = { id: crypto.randomBytes(16).toString('hex'), name, desc: desc || '', at: this.f._now(), by: this.f.owner().name, size: Buffer.byteLength(JSON.stringify(snap)), auto: !!o.auto, print: this.prints(snap)[2], fmt: 2, n: null, before: null, snapshot: snap };
    if (o.auto && o.before != null) { const n = (this.fnOf(label).auto_n || 0) + 1; this.fn[label] = Object.assign(this.fnOf(label), { auto_n: n }); Object.assign(v, { n, before: o.before, name: name.replace('{n}', String(n)) }); }
    vs.push(v);
    if (!o.auto) (this.f.vactive = this.f.vactive || {})[label] = { id: v.id, print: v.print };
    await this.f.notifyStore({ what: 'versions', label, client: o.client || '' });
    return this.meta(v);
  }

  // ---- what making a version active would do
  who(k, it) {
    const d = (it && it.dom) || dom(k), platform = it && it.kind === 'entry' ? it.platform : d === 'scene' ? 'homeassistant' : d, uid = it && it.id != null && it.id !== '' ? String(it.id) : null, there = this.has(k);
    if (uid == null) return there ? { state: 'byname', id: k, holder: null } : { state: 'missing', id: null, holder: null };
    const mine = this.ents().filter((e) => dom(e.entity_id) === d && e.platform === platform && e.unique_id != null && String(e.unique_id) === uid);
    if (mine.length > 1) return { state: 'ambiguous', id: null, holder: null, ids: mine.map((e) => e.entity_id) };
    if (mine.length === 1) return mine[0].entity_id === k ? { state: 'same', id: k, holder: null } : { state: 'renamed', id: mine[0].entity_id, holder: there ? k : null };
    // (a piece set up in YAML has no registry entry in the fake: it is the one at its entity id while that has no unique id of another)
    if (there && it && it.yaml && !(this.ent(k) && this.ent(k).unique_id != null && String(this.ent(k).unique_id) !== uid)) return { state: 'same', id: k, holder: null };
    return there ? { state: 'reused', id: null, holder: k } : { state: 'missing', id: null, holder: null };
  }
  async readPiece(k, it, live) {
    const d = it.dom || dom(k), e = this.ent(live) || {};
    if (it.kind === 'entry') { const entry = (this.f.helperEntries || []).find((x) => x.entry_id === e.config_entry_id); return entry ? clone(entry.options || {}) : null; }
    if (d === 'scene') return this.stored('scene', e.unique_id || it.id);
    if (d === 'automation' || d === 'script') return this.liveCfg(d, live);
    return this.helper(d, e.unique_id != null ? e.unique_id : it.id);
  }
  shared(k, label, mine, logic) {
    const fns = new Set(this.functions()), others = ((this.ent(k) || {}).labels || []).filter((l) => l !== label && fns.has(l));
    if (others.length) return { code: 'also_in', fns: others.map((l) => (this.f.labels.find((x) => x.label_id === l) || {}).name || l) };
    const users = this.usedBy(k, logic, mine);
    return users.length ? { code: 'used_by', users, names: users.map((u) => this.nameOf(u)) } : null;
  }
  regFields(want, e) {
    const cur = this.reg(e), out = {};
    ['name', 'icon', 'area_id', 'hidden_by', 'disabled_by'].forEach((f) => { if ((want[f] || null) !== (cur[f] || null)) out[f] = want[f] || null; });
    if (canon((want.aliases || []).slice().sort()) !== canon(cur.aliases)) out.aliases = (want.aliases || []).slice().sort();
    if (canon(want.categories || {}) !== canon(cur.categories)) out.categories = Object.assign(Object.fromEntries(Object.keys(cur.categories).filter((s) => !(s in (want.categories || {}))).map((s) => [s, null])), want.categories || {});
    const labels = (want.labels || []).filter((l) => this.f.labels.some((x) => x.label_id === l)).sort();
    if (canon(labels) !== canon(cur.labels)) out.labels = (e.labels || []).filter((l) => !cur.labels.includes(l)).concat(labels).sort();
    return out;
  }
  async deletable(k) {
    const d = dom(k), e = this.ent(k) || {};
    if (d === 'automation') { const cfg = await this.liveCfg(d, k); return !!(cfg && cfg.id != null && await this.stored(d, cfg.id)); }
    if (d === 'script') return !!(await this.stored(d, e.unique_id || k.slice(7)));
    if (d === 'scene') return !!(e.unique_id && await this.stored('scene', e.unique_id));
    return HELPERS.has(d) && e.platform === d && e.unique_id != null && !!(await this.helper(d, e.unique_id));
  }
  async extra(k) {
    const e = this.ent(k), d = dom(k), out = { who: e ? [e.platform, e.unique_id == null ? null : String(e.unique_id)] : null, labels: e ? [...(e.labels || [])].sort() : [] };
    if (d === 'automation' || d === 'script') out.cfg = canon(await this.liveCfg(d, k));
    else if (HELPERS.has(d) && e && e.unique_id != null) out.cfg = canon(await this.helper(d, e.unique_id));
    return out;
  }
  async plan(label, vid, keys) {
    const version = (this.f.versions[label] || []).find((x) => x.id === vid);
    if (!version) throw HAError('not_found', 'No such version');
    const snap = version.snapshot || {}, kindOf = (k, it) => (it.kind === 'entry' ? 'entry' : CONFIG.has(it.dom || dom(k)) ? 'config' : HELPERS.has(it.dom || dom(k)) ? 'helper' : null);
    const items = Object.fromEntries(Object.entries(snap.items || {}).filter(([k, it]) => it && kindOf(k, it))), verMembers = snap.members || [];
    const cur = this.members(label), curSet = new Set(cur), logic = await this.logic(), park = this.fnOf(label).park || null;
    const who = Object.fromEntries(Object.entries(items).map(([k, it]) => [k, this.who(k, it)]));
    const liveOf = (k) => { const w = who[k] || (this.has(k) ? { state: 'byname', id: k } : { state: 'missing', id: null }); return ['same', 'renamed', 'byname'].includes(w.state) ? w.id : null; };
    const read = {}, differs = new Set();
    for (const [k, it] of Object.entries(items)) { const live = liveOf(k); if (!live || it.cfg == null) continue; read[k] = await this.readPiece(k, it, live); if (read[k] != null && canon(read[k]) !== canon(it.cfg)) differs.add(k); }
    const p = Object.fromEntries(['write', 'recreate', 'same', 'yaml', 'rejoin', 'added', 'missing', 'taken', 'held', 'lost', 'on', 'off', 'values', 'reg', 'unpark', 'entry_gone', 'yaml_differs', 'ambiguous', 'value_left'].map((f) => [f, []]));
    const moved = {}, holds = {};
    for (const [k, it] of Object.entries(items)) {
      const w = who[k], d = it.dom || dom(k), live = liveOf(k);
      if (w.state === 'ambiguous') { p.ambiguous.push(k); continue; }
      if (w.state === 'renamed') moved[k] = w.id;
      if (it.yaml || it.cfg == null || (!it.id && (d === 'automation' || d === 'script'))) { p.yaml.push(k); if (w.state === 'reused' || w.state === 'missing') p.lost.push(k); else if (differs.has(k)) p.yaml_differs.push(k); continue; }
      if (it.kind === 'entry') { (live == null || read[k] == null ? p.entry_gone : differs.has(k) ? p.write : p.same).push(k); continue; }
      if (w.state === 'reused') p.taken.push(k);
      (live == null ? p.recreate : live !== k || differs.has(k) ? p.write : p.same).push(k);
    }
    verMembers.forEach((k) => {
      if (p.recreate.includes(k)) return;
      if (k.startsWith('device:')) { if (!curSet.has(k) && this.f.devices.some((d) => d.id === k.slice(7))) p.rejoin.push(k); return; }
      const live = liveOf(k);
      if (live && (!curSet.has(live) || live !== k)) p.rejoin.push(k);
      if (live && park && ((this.ent(live) || {}).labels || []).includes(park)) p.unpark.push(k);
    });
    Object.entries(items).forEach(([k, it]) => {
      if ((it.dom || dom(k)) !== 'automation' || typeof it.on !== 'boolean' || p.ambiguous.includes(k)) return;
      const live = liveOf(k);
      if (!live && (p.yaml.includes(k) || !p.recreate.includes(k))) return;
      if (it.on !== (!live ? true : this.isOn(live))) (it.on ? p.on : p.off).push(k);
    });
    Object.entries(items).forEach(([k, it]) => {
      if (!('value' in it) || !VALUES.has(it.dom || dom(k))) return;
      const live = liveOf(k);
      if (!live) { if (p.recreate.includes(k)) p.values.push(k); return; }
      if (String(this.value(live)) === String(it.value) || Number(this.value(live)) === Number(it.value)) return;
      (this.changedBy(live, logic).length ? p.value_left : p.values).push(k);
    });
    Object.entries(items).forEach(([k, it]) => { if (!it.reg) return; const live = liveOf(k); if ((!live && p.recreate.includes(k) && Object.values(it.reg).some((v) => v && (!Array.isArray(v) || v.length) && (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length))) || (live && this.ent(live) && Object.keys(this.regFields(it.reg, this.ent(live))).length)) p.reg.push(k); });
    const gone = p.taken.concat(Object.keys(moved), p.lost, p.entry_gone);
    if (gone.length) new Set(p.write.concat(p.recreate, p.rejoin, p.on, p.off, p.values, p.reg)).forEach((k) => { const it = items[k], names = it && it.cfg ? gone.filter((t) => t !== k && namesId(it.cfg, t)) : []; if (names.length) holds[k] = names; });
    p.held = Object.keys(holds).sort();
    ['write', 'recreate', 'rejoin', 'on', 'off', 'values', 'reg', 'unpark'].forEach((f) => { p[f] = p[f].filter((k) => !holds[k]); });
    const matched = new Set([...new Set(verMembers.concat(Object.keys(items)))].filter((k) => !k.startsWith('device:')).map(liveOf).filter(Boolean));
    const other = new Set(Object.keys(items).filter((k) => who[k].state === 'reused' || (who[k].state === 'renamed' && who[k].holder === k))), verSet = new Set(verMembers);
    const logicKind = (k) => CONFIG.has(dom(k)) || HELPERS.has(dom(k)) || !!((this.ent(k) || {}).config_entry_id && (this.f.helperEntries || []).some((x) => x.entry_id === this.ent(k).config_entry_id));
    const shared = [], kinds = {}, allowed = {};
    for (const k of cur.filter((x) => !matched.has(x) && (!verSet.has(x) || other.has(x)))) {
      if (k.startsWith('device:') || !logicKind(k)) { p.added.push(k); kinds[k] = 'other'; continue; }
      const why = this.shared(k, label, curSet, logic);
      if (why) { shared.push({ k, why }); continue; }
      p.added.push(k); kinds[k] = 'logic'; allowed[k] = ['park', 'leave'].concat(await this.deletable(k) ? ['delete'] : []);
    }
    p.missing = Object.keys(snap.devices || {}).filter((d) => !this.f.devices.some((x) => x.id === d));
    const extra = {};
    for (const k of p.added.concat(shared.map((x) => x.k))) if (!k.startsWith('device:')) extra[k] = await this.extra(k);
    const writeShared = p.write.map((k) => ({ k, why: this.shared(liveOf(k) || k, label, curSet, logic) })).filter((x) => x.why);
    const now = await this.now(label, logic);
    const refuse = [['ambiguous', 'ambiguous'], ['yaml_differs', 'yaml_differs'], ['yaml_gone', 'lost'], ['entry_gone', 'entry_gone'], ['id_taken', 'taken'], ['held', 'held']].filter(([, f]) => p[f].length).map(([code, f]) => ({ code, items: p[f].slice() }));
    if (p.missing.length) refuse.push({ code: 'device_gone', devices: p.missing.map((d) => ((snap.devices || {})[d] || {}).name || d) });
    // (0.38.0rc2, R04, R05) the version made active last stands for now only with its automations on and off, and its
    // checks, as they are now (as the integration's _recovers)
    const res = this.resolve(label, now, keys), found = res.active;
    const recovers = !!found && (found.fmt || 1) >= 2 && Object.entries(now.items || {}).every(([k, it]) => !('on' in it) || (((found.snapshot || {}).items || {})[k] || {}).on === it.on)
      && canon((found.snapshot || {}).checks || []) === canon(now.checks || []);
    const active = found, savedAs = active && recovers && active.id !== vid ? active : null;
    const names = Object.fromEntries([...new Set(Object.keys(items).concat(verMembers, cur))].map((k) => [k, (items[k] && items[k].name) || (k.startsWith('device:') ? ((this.f.devices.find((d) => d.id === k.slice(7)) || {}).name || k) : this.nameOf(k))]));
    const checks = 'checks' in snap && canon(snap.checks || []) !== canon(now.checks || []);
    const only = verMembers.filter((k) => !(curSet.has(k) || (liveOf(k) && curSet.has(liveOf(k)))));
    const out = Object.assign({ version: { id: version.id, name: version.name, at: version.at, fmt: version.fmt || 1, auto: !!version.auto, n: version.n || null, before: version.before != null ? version.before : null } }, p, {
      moved, holds, shared, writeShared, unread: false, kinds, allowed, extra_default: this.fnOf(label).extra, addedWho: Object.fromEntries(p.added.map((k) => [k, extra[k] ? extra[k].who : null])), extra, checks, layout: !!snap.layout, refuse, only, changed: [...differs],
      saved_as: savedAs ? { id: savedAs.id, name: savedAs.name, auto: !!savedAs.auto, n: savedAs.n || null, before: savedAs.before != null ? savedAs.before : null } : null, is_active: !!(active && active.id === vid), recovers, auto_n: savedAs || (active && recovers && active.id === vid) ? null : (this.fnOf(label).auto_n || 0) + 1,
      warn: { nodered: null, blueprints: [] }, names, now, liveLayout: now.layout });
    out.sig = hash(canon({ ver: canon(snap), at: version.at, live: res.prints, on: Object.fromEntries(Object.entries(now.items).filter(([, it]) => 'on' in it).map(([k, it]) => [k, it.on])), read, who, lists: p, moved, holds, liveLayout: now.layout, shared, extra, saved: savedAs ? savedAs.id : null, allowed, checks, park, checksNow: canon(now.checks || []), recovers }));
    const mine = this.f.engine && this.f.engine.plan ? this.f.engine.plan(out, { label, version_id: vid }) || out : out;
    Object.defineProperty(mine, '_x', { value: { items, read, who, liveOf, snap, version }, enumerable: false });
    return mine;
  }

  // ---- making it active
  async label(id, add, remove) {
    if (id.startsWith('device:')) { const d = this.f.devices.find((x) => x.id === id.slice(7)); if (!d) return; await this.f.ws({ type: 'config/device_registry/update', device_id: d.id, labels: (d.labels || []).filter((l) => !(remove || []).includes(l)).concat((add || []).filter((l) => !(d.labels || []).includes(l))) }); return; }
    const e = this.ent(id);
    if (!e) throw HAError('not_found', 'No entity ' + id);
    await this.f.ws({ type: 'config/entity_registry/update', entity_id: id, labels: (e.labels || []).filter((l) => !(remove || []).includes(l)).concat((add || []).filter((l) => !(e.labels || []).includes(l))) });
  }
  async parkingLabel(label, create) {
    const have = this.fnOf(label).park;
    if (have && this.f.labels.some((l) => l.label_id === have)) return have;
    if (!create) return null;
    const fnName = (this.f.labels.find((l) => l.label_id === label) || {}).name || label;
    const made = await this.f.ws({ type: 'config/label_registry/create', name: fnName + ' (parked)', icon: 'mdi:parking' });
    this.fn[label] = Object.assign(this.fnOf(label), { park: made.label_id });
    await this.f.notifyStore({ what: 'parking', label, client: '' });
    return made.label_id;
  }
  async park(label, id) {
    const lid = await this.parkingLabel(label, true);
    await this.label(id, [lid], [label]);
    if (dom(id) === 'automation' && this.isOn(id) !== false) await this.f.service('automation', 'turn_off', { entity_id: id });
  }
  async keep(k, label, cause) {
    const d = dom(k), e = this.ent(k) || {}, st = this.f.states.get(k);
    let item, kind = d, key;
    // (0.38.0) a helper set up through a form: its settings kept, and the entry removed (it can't be made again here)
    const entry = e.config_entry_id && (this.f.helperEntries || []).find((x) => x.entry_id === e.config_entry_id);
    if (entry) {
      const rec = { id: crypto.randomBytes(16).toString('hex'), at: this.f._now(), by: this.f.owner().name, cause, label: label || null, kind: 'entry', key: 'entry:' + entry.entry_id, name: this.nameOf(k), entity_id: k, item: { domain: entry.domain, title: entry.title, options: clone(entry.options || {}), entities: this.ents().filter((x) => x.config_entry_id === entry.entry_id).map((x) => x.entity_id).sort() }, entity: clone(e), state: st ? { state: st.state } : null };
      rec.size = Buffer.byteLength(JSON.stringify(rec));
      if (this.f.keptFull) throw HAError('kept_full', 'No room to keep a copy of what would be deleted: throw some kept copies away first');
      (this.f.kept = this.f.kept || []).push(rec);
      await this.call('api', { method: 'DELETE', path: `config/config_entries/entry/${entry.entry_id}` });
      return rec.id;
    }
    if (CONFIG.has(d)) { const cfg0 = d === 'automation' ? await this.liveCfg(d, k) : null, cid = d === 'automation' ? cfg0 && cfg0.id : e.unique_id || k.slice(7), cfg = await this.stored(d, cid); if (!cfg) throw HAError('invalid', 'It is set up in YAML, so it can\'t be deleted here'); item = { dom: d, entity_id: k, id: String(cid), cfg }; key = d + ':' + k; }
    else { const cfg = await this.helper(d, e.unique_id); if (!cfg) throw HAError('invalid', 'It is set up in YAML, so it can\'t be deleted here'); item = { dom: d, id: String(e.unique_id), cfg, entity_id: k }; kind = 'helper'; key = `helper:${d}:${e.unique_id}`; }
    const rec = { id: crypto.randomBytes(16).toString('hex'), at: this.f._now(), by: this.f.owner().name, cause, label: label || null, kind, key, name: this.nameOf(k), entity_id: k, item, entity: clone(e), state: st ? { state: st.state, attributes: clone(st.attributes || {}) } : null, on: d === 'automation' ? this.isOn(k) : null };
    rec.size = Buffer.byteLength(JSON.stringify(rec));
    if (this.f.keptFull) throw HAError('kept_full', 'No room to keep a copy of what would be deleted: throw some kept copies away first');
    (this.f.kept = this.f.kept || []).push(rec);
    if (CONFIG.has(d)) await this.call('api', { method: 'DELETE', path: `config/${d}/config/${encodeURIComponent(item.id)}` });
    else await this.call('ws', { type: d + '/delete', [d + '_id']: item.id });
    return rec.id;
  }
  async apply(m) {
    const label = m.label, plan = await this.plan(label, m.version_id, m.keys);
    if (this.f.store.mode !== 'full') throw HAError('not_allowed', 'Full manager is needed for this');
    if (m.sig != null && plan.sig !== m.sig) return { replanned: plan };
    if (plan.ambiguous.length) throw HAError('ambiguous', 'Two entities answer to one saved piece, so nothing was changed');
    const { items, read, liveOf, snap, version } = plan._x, rows = [], notes = [], name = (k) => plan.names[k] || k, devmap = m.devmap || {};
    const fail = (code, vk, state = 'not', why = '', data = {}) => rows.push({ key: 'x' + rows.length, name: vk ? name(vk) : null, state, code, why, vk: vk || null, data });
    const forced = (this.f.engine && this.f.engine.fail) || {};
    let back = plan.saved_as;
    if (!back && !(plan.is_active && plan.recovers)) { const s = await this.save(label, `Auto-save {n}, before "${version.name}"`, '', { auto: true, before: version.name }); back = { id: s.id, name: s.name, auto: true, n: s.n, before: s.before }; }
    const swap = (v) => (Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : typeof v === 'string' && devmap[v] ? devmap[v] : v);
    const newIds = {}, done = new Set(), bad = new Set();
    // helpers first, then the configs that may name them
    const order = (k) => (items[k].kind === 'entry' ? 1 : HELPERS.has(items[k].dom) ? 0 : 2);
    for (const k of plan.write.concat(plan.recreate).sort((a, b) => order(a) - order(b))) {
      const it = items[k], d = it.dom || dom(k), live = liveOf(k), e = live ? this.ent(live) : null, cfg = swap(it.cfg);
      try {
        if (forced[k]) throw HAError(forced[k], forced[k]);
        // each write only over what the plan read
        if (live && read[k] != null && canon(await this.readPiece(k, it, live)) !== canon(read[k])) throw HAError('stale', 'changed since it was reviewed');
        if (it.kind === 'entry') { const entry = (this.f.helperEntries || []).find((x) => x.entry_id === e.config_entry_id); entry.options = clone(cfg); await this.f.push(); }
        else if (CONFIG.has(d)) await this.f.api('POST', `config/${d}/config/${encodeURIComponent((e && e.unique_id) || it.id)}`, cfg);
        else if (live && await this.helper(d, e.unique_id)) await this.f.ws(Object.assign({ type: d + '/update', [d + '_id']: e.unique_id }, cfg));
        else { const made = await this.f.ws(Object.assign({ type: d + '/create' }, cfg)); newIds[k] = String(made.id); const got = this.ents().find((x) => x.platform === d && String(x.unique_id) === String(made.id)); if (got && got.entity_id !== k && !this.has(k)) await this.f.ws({ type: 'config/entity_registry/update', entity_id: got.entity_id, new_entity_id: k }); }
        done.add(k);
      } catch (err) { bad.add(k); fail(err.code === 'stale' ? 'stale_item' : 'failed', k, 'not', err.code === 'stale' ? '' : String(err.message || err)); }
    }
    plan.held.forEach((k) => fail(plan.taken.some((t) => (plan.holds[k] || []).includes(t)) ? 'held' : 'held_moved', k, 'held', '', { needs: plan.holds[k] || [] }));
    plan.taken.forEach((k) => fail('taken', null, 'held', '', { name: name(k), id: k }));
    plan.lost.forEach((k) => fail('yaml_lost', k, 'held', '', { id: k }));
    plan.entry_gone.forEach((k) => fail('entry_gone', k, 'held', '', { id: k }));
    plan.held.concat(plan.lost, plan.entry_gone).forEach((k) => bad.add(k));
    // whatever of the version names what wasn't put back is left as it is too
    for (let grew = true; grew;) { grew = false; for (const [k, it] of Object.entries(items)) { if (bad.has(k) || !it.cfg) continue; const on = [...bad].filter((b) => b !== k && namesId(it.cfg, b)); if (on.length) { bad.add(k); if ([plan.rejoin, plan.on, plan.off, plan.values, plan.reg].some((l) => l.includes(k))) fail('effects_held', k, 'held', '', { needs: on.map(name).join(', ') }); grew = true; } } }
    const idNow = (k) => { if (k.startsWith('device:')) return this.f.devices.some((d) => d.id === k.slice(7)) ? k : null; const it = items[k], w = this.who(k, newIds[k] ? Object.assign({}, it, { id: newIds[k], yaml: false }) : it); return ['same', 'renamed', 'byname'].includes(w.state) ? w.id : null; };
    const park = await this.parkingLabel(label, false);
    for (const k of [...new Set(plan.rejoin.concat(plan.recreate, plan.write.filter((x) => (snap.members || []).includes(x))))]) {
      if (bad.has(k)) continue;
      let id = idNow(k);
      if (!id) { fail('verify_missing', k); continue; }
      if (!k.startsWith('device:') && id !== k && plan.recreate.includes(k) && !plan.taken.includes(k) && !this.has(k)) { await this.f.ws({ type: 'config/entity_registry/update', entity_id: id, new_entity_id: k }); id = k; }
      await this.label(id, [label], park ? [park] : []);
    }
    for (const x of plan.shared) await this.label(x.k, [], [label]);
    const parked = [], deleted = [];
    for (const k of plan.added) {
      const want = (m.choices || {})[k], act = plan.kinds[k] === 'logic' ? (EXTRA.includes(want) ? want : EXTRA.includes(m.extra) ? m.extra : plan.extra_default) : 'leave';
      try {
        const still = plan.extra[k] && canon(await this.extra(k)) !== canon(plan.extra[k]);
        if (still) { fail('added_edited', null, 'not', '', { name: name(k) }); continue; }
        if (act === 'delete' && (plan.allowed[k] || []).includes('delete')) deleted.push({ k, name: name(k), kept: await this.keep(k, label, 'version') });
        else if (act === 'leave') await this.label(k, [], [label]);
        else { if (act === 'delete') notes.push({ key: k, vk: null, name: name(k), why: 'parked_not_deleted' }); await this.park(label, k); parked.push(k); }
      } catch (err) { if (err.code === 'kept_full') throw err; fail('failed', null, 'not', String(err.message || err), { name: name(k) }); }
    }
    for (const [ks, svc] of [[plan.on, 'turn_on'], [plan.off, 'turn_off']]) { const ids = ks.filter((k) => !bad.has(k)).map(idNow).filter(Boolean); if (ids.length) await this.f.service('automation', svc, { entity_id: ids }); }
    // (as the integration's, rc9: the board's Make active is a person's, so it ends the pause; Pause keeps only what
    // the version doesn't decide, or what is unavailable, held by a person)
    const released = [];
    { const [list, known, holds0] = this.held(label);
      if (list.length || holds0.length) {
        const decided = new Set(Object.entries(items).filter(([k, it]) => it && (it.dom || dom(k)) === 'automation' && typeof it.on === 'boolean').map(([k]) => idNow(k)).filter(Boolean)), na = this.heldNow(label).na;
        const keep = list.filter((x) => !decided.has(x) || na.includes(x)), holds = keep.length ? ['@person'] : [];
        if (canon(keep) !== canon(list) || canon(holds) !== canon(holds0)) await this.setHeld(label, keep, known, holds);
        holds0.filter((h) => !holds.includes(h) && h !== '@person').forEach((h) => released.push(h));
      } }
    for (const k of plan.values) { const id = !bad.has(k) && idNow(k); if (!id) continue; const d = dom(id), v = items[k].value; if (d === 'input_boolean') await this.f.service(d, v === 'on' ? 'turn_on' : 'turn_off', { entity_id: id }); else if (d === 'input_number') await this.f.service(d, 'set_value', { entity_id: id, value: v }); else await this.f.setState(id, v, (this.f.states.get(id) || {}).attributes); }
    for (const k of plan.reg) { const id = !bad.has(k) && idNow(k); if (!id || !this.ent(id)) continue; const fields = this.regFields(items[k].reg, this.ent(id)); if (Object.keys(fields).length) await this.f.ws(Object.assign({ type: 'config/entity_registry/update', entity_id: id }, fields)); }
    plan.value_left.forEach((k) => notes.push({ key: k, vk: k, name: name(k), why: 'value_left' }));
    if (plan.checks) { this.f.checks[label] = clone(snap.checks || []); this.f.checkRevs = Object.assign({}, this.f.checkRevs, { [label]: ((this.f.checkRevs || {})[label] || 0) + 1 }); await this.f.notifyStore({ what: 'checks', label, client: '' }); }
    if (snap.layout) {
      const live = clone((this.f.store.data.layouts || {})[label] || null), view = live ? live.view : null;
      if (live) delete live.view;
      const noPause = (L) => { if (!L) return L; const c = clone(L); ['paused', 'pausedIds', 'holds'].forEach((k) => delete c[k]); return c; };
      const pause = Object.fromEntries(['paused', 'pausedIds', 'holds'].filter((k) => live && k in live).map((k) => [k, live[k]]));
      if (canon(noPause(plan.liveLayout)) !== canon(noPause(live))) fail('layout_left', null);
      else { (this.f.store.data.layouts = this.f.store.data.layouts || {})[label] = Object.assign(noPause(snap.layout), { view: view || null }, pause); const rev = (this.f.store.revs[label] = (this.f.store.revs[label] || 0) + 1); await this.f.notifyStore({ what: 'layout', label, rev, client: '' }); }
    }
    // read back: planned again, what is still to write isn't as the version has it
    const skip = { yaml: plan.yaml, held: plan.held, lost: plan.lost, entry_gone: plan.entry_gone, value_left: plan.value_left };
    (await this.verify(label, m.version_id, skip, newIds)).bad.forEach((x) => { if (!rows.some((r) => r.vk === x.k)) fail('verify_' + x.why, x.k); });
    const failed = rows.filter((r) => r.state !== 'done');
    if (!failed.length) { const nowSnap = await this.now(label); (this.f.vactive = this.f.vactive || {})[label] = { id: version.id, print: this.printFor(this.prints(nowSnap), version) }; if (back && back.id && back.id !== version.id) this.fn[label] = Object.assign(this.fnOf(label), { prev: back.id }); }
    [...done].filter((k) => !rows.some((r) => r.vk === k)).forEach((k) => rows.push({ key: 'd:' + k, name: name(k), state: 'done', code: '', why: '', vk: k, data: {} }));
    await this.f.notifyStore({ what: 'versions', label, client: '' });
    await this.f.notifyStore({ what: 'switch', label, version: m.version_id, ok: !failed.length, by: '', client: '' });
    // (rc10) what another function's pause held (none here: no automation of the fake is in two functions)
    const out = { ok: !failed.length, active: !failed.length, noted: true, waits: [], elsewhere: {}, released, version: plan.version, back: back || null, rows, notes, parked, deleted, ids: newIds, skip, warn: plan.warn, warning: null };
    return this.f.engine && this.f.engine.apply ? this.f.engine.apply(out, m) || out : out;
  }
  async verify(label, vid, skip, newIds) {
    const version = (this.f.versions[label] || []).find((x) => x.id === vid);
    if (!version) throw HAError('not_found', 'No such version');
    const snap = version.snapshot || {}, left = new Set((skip.yaml || []).filter((k) => !((snap.items || {})[k] || {}).id).concat(skip.held || [], skip.lost || [], skip.entry_gone || [])), cur = new Set(this.members(label)), bad = [], ok = [];
    for (const [k, it] of Object.entries(snap.items || {})) {
      if (!it || left.has(k) || (it.cfg == null && !it.yaml)) continue;
      const w = this.who(k, newIds && newIds[k] ? Object.assign({}, it, { id: newIds[k], yaml: false }) : it), live = ['same', 'renamed'].includes(w.state) || (w.state === 'byname' && it.yaml) ? w.id : null;
      if (!live) { bad.push({ k, why: 'missing' }); continue; }
      if (!it.yaml && it.cfg != null) { const now = await this.readPiece(k, newIds && newIds[k] ? Object.assign({}, it, { id: newIds[k] }) : it, live); if (!now || Object.keys(it.cfg).some((f) => f !== 'id' && canon(now[f]) !== canon(it.cfg[f]))) { bad.push({ k, why: 'differs' }); continue; } }
      if ((snap.members || []).includes(k) && !cur.has(live)) { bad.push({ k, why: 'out' }); continue; }
      if ((it.dom || dom(k)) === 'automation' && typeof it.on === 'boolean' && this.isOn(live) !== it.on) { bad.push({ k, why: 'switch' }); continue; }
      ok.push(k);
    }
    return { bad, ok };
  }
  async parked(label) {
    const out = [];
    for (const [lid, fnLabel] of Object.entries(this.parking())) {
      if (label != null && fnLabel !== label) continue;
      for (const e of this.ents().filter((x) => (x.labels || []).includes(lid))) {
        const held = (this.f.versions[fnLabel] || []).filter((v) => Object.entries((v.snapshot || {}).items || {}).some(([k, it]) => (it.id != null && e.unique_id != null && String(it.id) === String(e.unique_id) && (it.dom || dom(k)) === dom(e.entity_id)) || (it.id == null && k === e.entity_id))).map((v) => ({ id: v.id, name: v.name, auto: !!v.auto }));
        out.push({ label: fnLabel, parking: lid, entity_id: e.entity_id, name: this.nameOf(e.entity_id), versions: held, running: this.isOn(e.entity_id) === true });
      }
    }
    return out;
  }
  // a copy of an automation or script set up in YAML, kept to move it (nothing is changed)
  async yamlCopy(label, k) {
    const d = dom(k), e = this.ent(k) || {}, st = this.f.states.get(k);
    if (d !== 'automation' && d !== 'script') throw HAError('invalid', 'Only an automation or a script set up in YAML can be moved this way');
    const cfg = await this.liveCfg(d, k);
    if (!cfg) throw HAError('not_found', 'There is no such automation or script');
    const cid = d === 'automation' ? (cfg.id != null && cfg.id !== '' ? String(cfg.id) : null) : String(e.unique_id || k.slice(7));
    if (cid == null) throw HAError('no_id', 'It has no id, so Home Assistant couldn\'t keep it as the same automation: give it an id in your YAML first');
    if (await this.stored(d, cid)) throw HAError('invalid', 'It is in Home Assistant\'s own storage already');
    const rec = { id: crypto.randomBytes(16).toString('hex'), at: this.f._now(), by: this.f.owner().name, cause: 'yaml', label: label || null, kind: d, key: d + ':' + k, name: this.nameOf(k), entity_id: k, item: { dom: d, entity_id: k, id: cid, cfg }, entity: clone(e), state: st ? { state: st.state, attributes: clone(st.attributes || {}) } : null, on: d === 'automation' ? this.isOn(k) : null };
    rec.size = Buffer.byteLength(JSON.stringify(rec));
    this.f.kept = (this.f.kept || []).filter((r) => !(r.cause === 'yaml' && r.entity_id === k)).concat([rec]);
    return { kept: rec.id, name: rec.name, id: cid };
  }
  // ---- (0.38.0rc7) the board's Pause, Resume, all on and "as a version has them" (switching.py board_onoff): what
  // each did kept, taken back or done again only while it is as it was left, each the same automation
  ops() { return (this.f.onOps = this.f.onOps || new Map()); }
  held(label) {
    const L = (this.f.store.data.layouts || {})[label] || {}, list = Array.isArray(L.paused) ? L.paused.slice() : [];
    // (rc8: who holds it; a list from before holds is a person's)
    return [list, L.pausedIds && typeof L.pausedIds === 'object' ? Object.assign({}, L.pausedIds) : {}, Array.isArray(L.holds) ? L.holds.slice() : list.length ? ['@person'] : []];
  }
  autos(label) { return this.ents().filter((e) => dom(e.entity_id) === 'automation' && !e.disabled_by && (e.labels || []).includes(label)).map((e) => e.entity_id).sort(); }
  uid(id) { const e = this.ent(id); return e && e.unique_id != null ? String(e.unique_id) : ''; }
  heldNow(label) {
    const [list, ids] = this.held(label), out = { off: [], on: [], na: [], replaced: [], removed: [] };
    list.forEach((id) => {
      const e = this.ent(id);
      if (!e || e.disabled_by || !(e.labels || []).includes(label)) out.removed.push(id);
      else if (ids[id] && ids[id] !== this.uid(id)) out.replaced.push(id);
      else { const v = this.isOn(id); out[v == null ? 'na' : v ? 'on' : 'off'].push(id); }
    });
    return out;
  }
  async setHeld(label, list, known, holds) {
    const L = clone((this.f.store.data.layouts || {})[label]) || {};
    // (as the integration, rc10: a hold lasts with nothing listed too)
    const hs = holds ? [...new Set(holds)] : list.length ? this.held(label)[2] : [];
    if (list.length) { L.paused = list; L.pausedIds = Object.fromEntries(list.map((id) => [id, (known || {})[id] || this.uid(id)])); } else { delete L.paused; delete L.pausedIds; }
    if (hs.length) L.holds = hs; else delete L.holds;
    await this.f.ws({ type: 'functions_board/set_layout', label, layout: L });
  }
  async flip(ids, on) {
    if (!ids.length) return null;
    try { await this.call('svc', { domain: 'automation', service: on ? 'turn_on' : 'turn_off', data: {}, target: { entity_id: ids } }); }
    catch (e) { if (e && ['not_allowed', 'no_snapshot'].includes(e.code)) throw e; return (e && e.message) || String(e); }
    return null;
  }
  // (as the integration's Switch.board_onoff, rc8: the board's Pause is a person's hold, its Resume and its
  // "all on" and "as saved" let go of every hold; what is unavailable stays listed and is said)
  async onoff(m) {
    const label = m.label, before = this.held(label), states = Object.fromEntries(this.autos(label).map((x) => [x, this.isOn(x)]));
    const uids = Object.fromEntries(Object.keys(states).map((x) => [x, this.uid(x)]));
    let askOn = [], askOff = [], on = [], off = [], skipped = [], version = null, why = null, waiting = [], released = [];
    if (m.what === 'pause') {
      const now = this.heldNow(label), back = now.off.concat(now.na);
      askOff = Object.keys(states).filter((x) => states[x] === true);
      await this.flip(askOff, false);
      off = askOff.filter((x) => this.isOn(x) === false);
      const was = Object.fromEntries(Object.entries(before[1]).filter(([k]) => back.includes(k) && !off.includes(k)));
      const listed = [...new Set(back.concat(off))];
      await this.setHeld(label, listed, was, listed.length || before[2].length ? before[2].concat(['@person']) : []);
    } else if (m.what === 'resume') {
      const now = this.heldNow(label);
      askOn = now.off;
      await this.flip(askOn, true);
      on = askOn.filter((x) => this.isOn(x) === true);
      const failed = askOn.filter((x) => !on.includes(x));
      waiting = now.na;
      const keepR = before[0].filter((x) => now.na.includes(x) || failed.includes(x)), holdsR = keepR.length ? ['@person'] : [];
      await this.setHeld(label, keepR, before[1], holdsR);
      released = before[2].filter((h) => !holdsR.includes(h));
    } else if (m.what === 'all' || m.what === 'version') {
      if (m.what === 'all') askOn = Object.keys(states).filter((x) => states[x] === false);
      else {
        const v = (this.f.versions[label] || []).find((x) => x.id === m.version_id);
        if (!v) throw HAError('not_found', 'No such version');
        version = { id: v.id, name: v.name, auto: !!v.auto };
        const park = this.fnOf(label).park;
        for (const [k, it] of Object.entries(((v.snapshot || {}).items) || {})) {
          if (!it || (it.dom || dom(k)) !== 'automation' || typeof it.on !== 'boolean') continue;
          const w = this.who(k, it), id = ['same', 'renamed', 'byname'].includes(w.state) ? w.id : null, e = id && this.ent(id);
          const why = w.state === 'ambiguous' ? 'ambiguous' : !e ? 'missing' : e.disabled_by ? 'disabled' : park && (e.labels || []).includes(park) ? 'parked' : !(e.labels || []).includes(label) ? 'outside' : this.isOn(id) == null ? 'unavailable' : null;
          if (why) skipped.push({ k, name: it.name || k, why });
          else if (this.isOn(id) !== it.on) { (it.on ? askOn : askOff).push(id); uids[id] = this.uid(id); }
        }
      }
      // (each half sent whatever became of the other, as the integration does)
      const why1 = await this.flip(askOn, true), why2 = await this.flip(askOff, false);
      why = why1 || why2;
      on = askOn.filter((x) => this.isOn(x) === true);
      off = askOff.filter((x) => this.isOn(x) === false);
      const now = this.heldNow(label), failedOn = askOn.filter((x) => !on.includes(x));
      waiting = before[0].filter((x) => now.na.includes(x));
      const keep = before[0].filter((x) => waiting.includes(x) || (now.off.includes(x) && failedOn.includes(x)));
      const holds = keep.length ? ['@person'] : [];
      if (canon(keep) !== canon(before[0]) || canon(holds) !== canon(before[2])) { await this.setHeld(label, keep, before[1], holds); released = before[2].filter((h) => !this.held(label)[2].includes(h)); }
    } else throw HAError('not_allowed', `${m.what} isn't something the board turns on and off`);
    const op = crypto.randomBytes(16).toString('hex'), after = this.held(label);
    this.ops().set(op, Object.assign({ label, switched: on.map((x) => [x, uids[x] || '', false, true]).concat(off.map((x) => [x, uids[x] || '', true, false])) }, this.delta(before, after)));
    const asked = askOn.concat(askOff);
    return { op, on, off, not: asked.filter((x) => !on.includes(x) && !off.includes(x)), waiting, skipped, held: after[0], version, why, released: released.filter((h) => h !== '@person'), elsewhere: [] };
  }
  delta(before, after) {
    return {
      added: Object.fromEntries(after[0].filter((x) => !before[0].includes(x)).map((x) => [x, after[1][x] || ''])),
      dropped: Object.fromEntries(before[0].filter((x) => !after[0].includes(x)).map((x) => [x, before[1][x] || ''])),
      holdsAdded: after[2].filter((h) => !before[2].includes(h)), holdsDropped: before[2].filter((h) => !after[2].includes(h)),
    };
  }
  eligible(label, id, uid) { const e = this.ent(id); return !!e && (!uid || this.uid(id) === uid) && !e.disabled_by && (e.labels || []).includes(label); }
  backPlan(op, undo) {
    const todo = [], changed = [], waiting = [];
    op.switched.forEach(([id, uid, from, to]) => {
      const left = undo ? to : from, target = undo ? from : to, now = this.isOn(id);
      if (!this.eligible(op.label, id, uid)) changed.push(id); else if (now == null) waiting.push(id); else if (now !== left) changed.push(id); else todo.push([id, uid, target]);
    });
    return { todo, changed, waiting };
  }
  others(op, undo) { const releasing = undo ? op.holdsAdded : op.holdsDropped; return this.held(op.label)[2].filter((h) => !releasing.includes(h)); }
  // (as the integration's board_onoff_back, rc8: Pause's list changed one automation at a time, and what this did is
  // what the operation keeps for the next Undo or Redo)
  async onoffBack(m) {
    const op = this.ops().get(m.op);
    if (!op) throw HAError('not_found', "This can't be taken back any more: Home Assistant was restarted since, or it was too long ago");
    const undo = m.dir === 'undo', label = op.label, plan = this.backPlan(op, undo), { changed, waiting } = plan, others = this.others(op, undo);
    const held = plan.todo.filter((x) => x[2] && others.length).map((x) => x[0]), todo = plan.todo.filter((x) => !held.includes(x[0]));
    await this.flip(todo.filter((x) => x[2]).map((x) => x[0]), true);
    await this.flip(todo.filter((x) => !x[2]).map((x) => x[0]), false);
    const done = todo.filter(([id, , t]) => this.isOn(id) === t).map((x) => x[0]), notdone = todo.map((x) => x[0]).filter((id) => !done.includes(id));
    const switchedIds = op.switched.map((x) => x[0]), [takeOff, putOn] = undo ? [op.added, op.dropped] : [op.dropped, op.added];
    const cur = this.held(label), lst = cur[0].slice(), ids = Object.assign({}, cur[1]), appliedOff = {}, appliedOn = {};
    for (const [id, uid] of Object.entries(takeOff)) {
      if (held.includes(id) || waiting.includes(id)) continue;
      const gone = !this.eligible(label, id, uid);
      if (done.includes(id) || !switchedIds.includes(id) || gone || changed.includes(id)) {
        if (lst.includes(id)) lst.splice(lst.indexOf(id), 1);
        if (done.includes(id) || !switchedIds.includes(id)) appliedOff[id] = uid;
      }
    }
    for (const [id, uid] of Object.entries(putOn)) {
      if ((done.includes(id) || !switchedIds.includes(id)) && this.eligible(label, id, uid) && !lst.includes(id)) { lst.push(id); ids[id] = uid; appliedOn[id] = uid; }
    }
    held.forEach((id) => { if (!lst.includes(id)) { lst.push(id); ids[id] = (op.switched.find((x) => x[0] === id) || [])[1] || ''; } });
    const whole = !notdone.length && !changed.length && !waiting.length, [holdOff, holdOn] = undo ? [op.holdsAdded, op.holdsDropped] : [op.holdsDropped, op.holdsAdded];
    let holds = cur[2].slice();
    if (whole || others.length || !lst.length) holds = holds.filter((h) => !holdOff.includes(h));
    if (whole || Object.keys(appliedOn).length) holds = holds.concat(holdOn.filter((h) => !holds.includes(h)));
    if (lst.length && !holds.length) holds = ['@person'];
    if (canon(lst) !== canon(cur[0]) || canon(holds) !== canon(cur[2])) await this.setHeld(label, lst, ids, holds);
    if (done.length || Object.keys(appliedOff).length || Object.keys(appliedOn).length || !notdone.length) {
      const pick = (o, keep) => Object.fromEntries(Object.entries(o).filter(([k]) => k in keep));
      Object.assign(op, { switched: op.switched.filter((x) => done.includes(x[0])) }, undo ? { added: pick(op.added, appliedOff), dropped: pick(op.dropped, appliedOn) } : { added: pick(op.added, appliedOn), dropped: pick(op.dropped, appliedOff) });
    }
    return { done, changed, not: notdone, waiting, held, held_by: held.length ? others : [], elsewhere: [], paused_changed: false };
  }

  async restoreKept(kid, ids = {}) {
    const rec = (this.f.kept || []).find((r) => r.id === kid);
    if (!rec) throw HAError('not_found', 'No such copy');
    if (rec.kind === 'entry') throw HAError('manual', 'A helper set up through a form can\'t be made again here: its settings are in the copy, to set it up again in Home Assistant');
    const it = rec.item, d = it.dom;
    // (still running from YAML: making it again would be two under one id)
    if (rec.kind !== 'helper' && rec.entity_id && !(await this.stored(d, it.id)) && await this.liveCfg(d, rec.entity_id)) throw HAError('yaml_there', 'It is still set up in YAML: take it out of your YAML file and reload, then make it again from the copy');
    if (rec.kind === 'helper' ? await this.helper(d, it.id) : await this.stored(d, it.id)) throw HAError('taken', 'Something is there under its id again, so the copy wasn\'t put over it');
    let uid = it.id;
    if (rec.kind === 'helper') uid = String((await this.call('ws', Object.assign({ type: d + '/create' }, it.cfg))).id);
    else await this.call('api', { method: 'POST', path: `config/${d}/config/${encodeURIComponent(it.id)}`, body: it.cfg });
    const e = this.ents().find((x) => dom(x.entity_id) === d && String(x.unique_id) === String(uid));
    let id = e ? e.entity_id : null;
    if (id && rec.entity_id && id !== rec.entity_id && !this.has(rec.entity_id)) { await this.f.ws({ type: 'config/entity_registry/update', entity_id: id, new_entity_id: rec.entity_id }); id = rec.entity_id; }
    // (its labels and categories: one made again under a new id since, the new one; one that is gone, left off)
    const cats = Object.fromEntries(Object.entries((rec.entity && rec.entity.categories) || {}).map(([sc, c]) => [sc, ids[c] || c]).filter(([sc, c]) => (this.f.categories[sc] || []).some((x) => x.category_id === c)));
    // (its settings refused: it is back all the same, said in a row, and the copy stays kept, as the integration does)
    const rows = [];
    if (id && rec.entity) await this.call('ws', Object.assign({ type: 'config/entity_registry/update', entity_id: id, name: rec.entity.name || null, icon: rec.entity.icon || null, area_id: rec.entity.area_id || null, labels: (rec.entity.labels || []).map((l) => ids[l] || l).filter((l) => this.f.labels.some((x) => x.label_id === l)) }, Object.keys(cats).length ? { categories: cats } : {})).catch((e) => { rows.push({ key: 'entity:' + id, name: rec.name, kind: 'entity', state: 'not', why: (e && e.message) || String(e), code: (e && e.code) || null, note: '', needs: [], id: null, now: null }); });
    if (id && rec.state && VALUES.has(d)) await this.f.setState(id, rec.state.state, (this.f.states.get(id) || {}).attributes);
    if (id && d === 'automation' && rec.on === false) await this.f.service('automation', 'turn_off', { entity_id: id });
    if (id && !rows.length) this.f.kept = this.f.kept.filter((r) => r.id !== kid);
    return { ok: !!id && !rows.length, entity_id: id, was: rec.entity_id, rows, notes: [] };
  }
}

// the engine's commands (ws_engine.py); undefined when the message isn't one
async function engine(fake, m) {
  const E = fake._engine || (fake._engine = new Engine(fake)), t = String(m.type || '').replace(/^functions_board\//, '');
  const gone = () => { if (fake.removed) throw HAError('not_set_up', 'Functions Board isn\'t set up'); };
  switch (t) {
    case 'version_now': { fake._admin(); const snap = await E.now(m.label), r = E.resolve(m.label, snap, m.keys); return { snapshot: snap, prints: r.prints, versions: (fake.versions[m.label] || []).map((v) => E.meta(v)), made: r.made, active: r.active ? r.active.id : null, wiring: r.wiring ? r.wiring.id : null, fn: E.fnOf(m.label) }; }
    case 'version_save': fake._admin(); gone(); return E.save(m.label, m.name, m.desc, { client: m.client });
    case 'version_overwrite': {
      fake._admin(); gone();
      const v = (fake.versions[m.label] || []).find((x) => x.id === m.version_id);
      if (!v) throw HAError('not_found', 'No such version');
      if (m.expect_at != null && v.at !== m.expect_at) throw HAError('stale', 'Someone saved over this version since you opened it: nothing was written over theirs');
      const snap = await E.now(m.label);
      Object.assign(v, { snapshot: snap, print: E.prints(snap)[2], fmt: 2, size: Buffer.byteLength(JSON.stringify(snap)), at: Math.max(fake._now(), (v.at || 0) + 1), by: fake.owner().name, auto: false }, m.desc != null ? { desc: m.desc } : {});
      (fake.vactive = fake.vactive || {})[m.label] = { id: v.id, print: v.print };
      await fake.notifyStore({ what: 'versions', label: m.label, client: m.client || '' });
      return E.meta(v);
    }
    case 'version_plan': fake._admin(); return E.plan(m.label, m.version_id, m.keys);
    case 'version_apply': fake._admin(); gone(); return E.apply(m);
    case 'version_check': {
      fake._admin();
      const got = await E.verify(m.label, m.version_id, m.skip || {}, m.ids || {}), bad = new Map(got.bad.map((x) => [x.k, x.why])), ok = new Set(got.ok);
      return { rows: (m.rows || []).map((r) => (r.state === 'done' || r.state === 'held' || !r.vk || r.code === 'stale_item' ? r : bad.has(r.vk) ? Object.assign({}, r, { state: 'not', code: 'verify_' + bad.get(r.vk), why: '', checked: true }) : ok.has(r.vk) ? Object.assign({}, r, { state: 'done', code: '', why: '', checked: true }) : r)) };
    }
    case 'version_settings': fake._admin(); gone(); if (!EXTRA.includes(m.extra)) throw HAError('invalid_format', 'not a choice'); E.fn[m.label] = Object.assign(E.fnOf(m.label), { extra: m.extra }); await fake.notifyStore({ what: 'versions', label: m.label, client: m.client || '' }); return { fn: E.fnOf(m.label) };
    case 'fn_onoff': fake._admin(); gone(); return E.onoff(m);
    case 'fn_onoff_check': { fake._admin(); const op = E.ops().get(m.op); if (!op) throw HAError('not_found', "This can't be taken back any more: Home Assistant was restarted since, or it was too long ago"); const r = E.backPlan(op, m.dir === 'undo'); return { changed: r.changed, paused_changed: false, n: r.todo.length, held_by: E.others(op, m.dir === 'undo') }; }
    case 'fn_onoff_back': fake._admin(); gone(); return E.onoffBack(m);
    case 'parked': fake._admin(); return { parked: await E.parked(m.label), parking: E.parking() };
    case 'parked_back': { fake._admin(); gone(); const lid = await E.parkingLabel(m.label, false); await E.label(m.entity_id, [m.label], lid ? [lid] : []); await fake.notifyStore({ what: 'parking', label: m.label, client: m.client || '' }); return { ok: true }; }
    case 'parked_delete': { fake._admin(); gone(); const lid = await E.parkingLabel(m.label, false), e = E.ent(m.entity_id); if (!e || !lid || !(e.labels || []).includes(lid)) throw HAError('not_found', 'It isn\'t parked for this function'); const kept = await E.keep(m.entity_id, m.label, 'park'); await fake.notifyStore({ what: 'parking', label: m.label, client: m.client || '' }); return { kept }; }
    case 'kept': fake._admin(); return { kept: (fake.kept || []).filter((r) => m.label == null || r.label === m.label).map((r) => ({ id: r.id, at: r.at, by: r.by, cause: r.cause, label: r.label, kind: r.kind, key: r.key, name: r.name, size: r.size, entity_id: r.entity_id })), room: { count: (fake.kept || []).length, bytes: (fake.kept || []).reduce((n, r) => n + r.size, 0), max_count: 500, max_bytes: 10000000 } };
    case 'kept_get': { fake._admin(); const r = (fake.kept || []).find((x) => x.id === m.kept_id); if (!r) throw HAError('not_found', 'No such copy'); return clone(r); }
    case 'kept_drop': { fake._admin(); gone(); if (!(fake.kept || []).some((x) => x.id === m.kept_id)) throw HAError('not_found', 'No such copy'); fake.kept = fake.kept.filter((x) => x.id !== m.kept_id); await fake.notifyStore({ what: 'kept', client: m.client || '' }); return { ok: true }; }
    case 'kept_restore': { fake._admin(); gone(); if (fake.store.mode !== 'full') throw HAError('not_allowed', 'Full manager is needed for this'); const out = await E.restoreKept(m.kept_id, m.ids || {}); await fake.notifyStore({ what: 'kept', client: m.client || '' }); return out; }
    // (0.38.0, step 2) the board's Delete: deleted with a copy kept first
    case 'item_delete': { fake._admin(); gone(); if (fake.store.mode !== 'full') throw HAError('not_allowed', 'Full manager is needed for this'); if (!fake.entities.has(m.entity_id) && !fake.states.has(m.entity_id)) throw HAError('invalid', 'It can\'t be deleted here'); const kept = await E.keep(m.entity_id, m.label || null, m.cause); await fake.notifyStore({ what: 'kept', label: m.label || null, client: m.client || '' }); return { kept }; }
    case 'yaml_copy': { fake._admin(); gone(); if (fake.store.mode !== 'full') throw HAError('not_allowed', 'Full manager is needed for this'); const out = await E.yamlCopy(m.label, m.entity_id); await fake.notifyStore({ what: 'kept', client: m.client || '' }); return out; }
    default: return undefined;
  }
}

module.exports = { engine, Engine };
