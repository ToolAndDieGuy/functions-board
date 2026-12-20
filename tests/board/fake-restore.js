// The board's put-back engine as it was before 0.38.0 (frontend/lib/restore.js, 0.22.0 to 0.37.2), kept only for the
// fake Home Assistant's Put back (fake-putback.js): the integration's own is engine.py now, held by
// tests/backend/test_engine.py and test_putback.py. Not the product's: it isn't changed to follow the integration's.
// The restore engine (0.22.0): one way to put things back as they were, for a snapshot of the whole home (and, as
// they move onto it, a deleted item's Undo and a version made active). It compares what a snapshot holds (`target`)
// with what's there now (`now`, read the same way), plans the steps in words a person can check, and carries out
// the ones ticked, every change through the write gateway.
//
// Items are keyed as snapshots key them: automation:<entity id>, script:…, scene:…, helper:<domain>:<id>,
// entry:<config entry id>, entity:<entity id>, device:<id>, area:<id>, label:<id>, category:<scope>:<id>,
// board:data, board:checks. What changed since and what's gone is ticked to start with; what was added since is
// not (deleting needs the person's say). A setup-flow helper that's gone can't be made again here: it's listed for
// the person to make in Home Assistant.

const { canon, domainOf, isIdentity, namesId, sameIdentity, isUnsure } = require('../lib/board-lib');

// the order things are put back in: what others name comes before what names it. (0.37.1, N49) Helpers come before
// automations, scripts and scenes: a config was saved, naming a helper's entity id, before the helper was back
// under that id (or, the id taken by something else since, under another).
const KINDS = ['label', 'category', 'helper', 'entry', 'automation', 'script', 'scene', 'entity', 'device', 'area', 'board'];
const CONFIGS = new Set(['automation', 'script', 'scene']);
// a write refused for one of these refuses every write after it: the batch stops
const FATAL = new Set(['no_snapshot', 'not_allowed']);

const same = (a, b) => canon(a) === canon(b);
const kindOf = (key) => key.split(':', 1)[0];

// an item's name for people
function restoreName(key, item) {
  const it = item || {}, cfg = it.cfg || {};
  return String(cfg.alias || cfg.name || it.name || it.title || it.entity_id || key.slice(key.indexOf(':') + 1));
}

// the registry fields a restore puts back
// (0.36.6, D19) a device's and an area's labels only: what the board changes on them. A snapshot keeps a device only
// while it has a label, so its name and area aren't known for every device, and were put back on ones renamed or moved
// in Home Assistant since, unasked
const REG = { entity: ['name', 'icon', 'area_id', 'labels', 'categories'], device: ['labels'], area: ['labels'] };
const pick = (it, fields) => Object.fromEntries(fields.map((f) => [f, it ? (f === 'labels' ? [...(it.labels || [])].sort() : f === 'categories' ? (it.categories || {}) : it[f] ?? null) : (f === 'labels' ? [] : f === 'categories' ? {} : null)]));

// (0.22.2) an automation, script or scene whose entity id changed since (the same config id), and its registry
// entry (the same platform and unique id), is the same item, not one gone and one added: what's there now is filed
// under the snapshot's key, so the step changes it where it is and keeps the entity id it has now
function renamedSince(target, now) {
  const out = Object.assign({}, now);
  const sameItem = (k, t, nk, n) => {
    const kind = kindOf(k);
    if (kind !== kindOf(nk)) return false;
    if (CONFIGS.has(kind)) return t.id != null && String(t.id) === String(n.id);
    // (0.37.1, N06) the domain too: a sensor and a binary sensor of one integration may share a unique id
    if (kind === 'entity') return !!t.platform && t.unique_id != null && t.platform === n.platform && String(t.unique_id) === String(n.unique_id) && domainOf(k.slice(k.indexOf(':') + 1)) === domainOf(nk.slice(nk.indexOf(':') + 1));
    return false;
  };
  const free = Object.keys(now).filter((k) => !(k in target));
  for (const k of Object.keys(target)) {
    if (k in now || !(CONFIGS.has(kindOf(k)) || kindOf(k) === 'entity')) continue;
    const nk = free.find((x) => x in out && sameItem(k, target[k], x, now[x]));
    if (nk) { out[k] = now[nk]; delete out[nk]; }
  }
  return out;
}

// who an item is, whatever its entity id: a config by its kind and id, a registry entry by its domain, platform and
// unique id; null when it has nothing to go by
function identKey(key, it) {
  const kind = kindOf(key);
  if (!it) return null;
  if (CONFIGS.has(kind)) return it.id != null ? kind + '|' + String(it.id) : null;
  if (kind === 'entity') return it.platform && it.unique_id != null ? ['entity', domainOf(key.slice(7)), it.platform, String(it.unique_id)].join('|') : null;
  return null;
}

// (0.36.3, D03) the same key, but not the same thing: an entity id (or a config's entity id) used since by another
// entity (another integration, another unique id), or by another config (another id). Its old settings aren't put on
// what has the id now
function reused(kind, t, n) {
  if (!t || !n) return false;
  if (kind === 'entity') return !!(t.platform && n.platform && t.unique_id != null && n.unique_id != null) && (t.platform !== n.platform || String(t.unique_id) !== String(n.unique_id));
  if (CONFIGS.has(kind)) return t.id != null && n.id != null && String(t.id) !== String(n.id);
  return false;
}

// ---- the plan: [{ key, kind, change: 'changed' | 'gone' | 'added', how, name, tick, target, now }]
//   how: 'save' (a config), 'make' (a helper made again), 'update', 'delete', 'options' (a setup-flow helper's
//   settings), 'registry', 'board', 'manual' (with why)
// o.ents: Home Assistant's whole entity registry as it is now (0.37.1, a second review: B3), to tell what was renamed
// since from what is gone (what's there now holds only what the snapshot covers)
function restorePlan(target, now, o = {}) {
  const steps = [];
  // (0.37.1, a third review: 04) what's there now as it was read, before what was renamed since is filed under the
  // snapshot's key: whether an entity id is still there is asked of this, never of the aliased copy
  const raw = now;
  now = renamedSince(target, now);
  const keys = [...new Set([...Object.keys(target), ...Object.keys(now)])].filter((k) => KINDS.includes(kindOf(k)));
  for (const key of keys) {
    const kind = kindOf(key), t = target[key], n = now[key];
    const step = (change, how, extra = {}) => steps.push(Object.assign({ key, kind, change, how, name: restoreName(key, t || n), tick: change !== 'added' && how !== 'manual', target: t, now: n }, extra));
    if (reused(kind, t, n)) { step('changed', 'manual', { why: 'reused_id' }); continue; }
    if (kind === 'entity' || kind === 'device' || kind === 'area') {
      const f = REG[kind], a = pick(t, f), b = pick(n, f);
      const tags = ['labels', 'categories'];
      // (0.36.6, D19) a device or area with no label now isn't in the snapshot of now: it's there, with none (one really
      // gone says so when it's written)
      if (t && !n && kind !== 'entity') { if ((t.labels || []).length) step('changed', 'registry'); continue; }
      if (t && n) { if (!same(a, b)) step('changed', 'registry'); }
      else if (t) step('gone', 'registry');  // its settings, once what it's made from is there again
      else if (kind !== 'area' && !same(pick(n, tags), pick(null, tags))) step('added', 'registry');  // labelled or filed since
      else if (kind === 'area' && (n.labels || []).length) step('added', 'registry');
      continue;
    }
    if (t && n && same(t, n)) continue;
    if (kind === 'board') { if (t) step(n ? 'changed' : 'gone', 'board'); continue; }
    if (CONFIGS.has(kind)) {
      if (t) step(n ? 'changed' : 'gone', 'save'); else step('added', 'delete');
    } else if (kind === 'helper') {
      if (t) step(n ? 'changed' : 'gone', n ? 'update' : 'make'); else step('added', 'delete');
    } else if (kind === 'entry') {
      if (t && n) { if (!same(t.options, n.options)) step('changed', 'options'); }
      else if (t) step('gone', 'manual', { why: 'entry_gone' });
      else step('added', 'delete');
    } else if (kind === 'label' || kind === 'category') {
      if (t) step(n ? 'changed' : 'gone', n ? 'update' : 'make'); else step('added', 'delete');
    }
  }
  depend(steps, target, now, Object.assign({}, o, { raw }));
  // (0.37.1, a third review: 17) something added since that is one of the snapshot's own items (the same config id,
  // or the same platform and unique id), under another entity id than the snapshot's, is never offered to delete as
  // an extra: it is listed to look at (its old entity id is another thing's, or a rename chain moved it on)
  const own = new Set(Object.entries(target).map(([k, t]) => identKey(k, t)).filter(Boolean));
  steps.forEach((st) => {
    if (st.change !== 'added' || !(CONFIGS.has(st.kind) || st.kind === 'entity')) return;
    if (own.has(identKey(st.key, st.now))) Object.assign(st, { how: 'manual', why: 'renamed_since', tick: false });
  });
  // in the order they're carried out: labels and categories first (what's made again gets a new id the rest use),
  // then helpers, configs, settings, the registries, the board's data, and what was added since last
  const rank = (s) => (s.change === 'added' && s.how === 'delete' ? 20 + (s.kind === 'label' || s.kind === 'category' ? 1 : 0) : KINDS.indexOf(s.kind));
  return steps.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// the labels a config names where Home Assistant types one (label_id, one or a list)
function labelsNamed(cfg) {
  const out = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (k === 'label_id') [].concat(x).forEach((l) => { if (typeof l === 'string') out.add(l); }); else walk(x); });
  };
  walk(cfg);
  return [...out];
}
// the entity id a helper in a snapshot had: kept with it, or on its registry entry (its platform and unique id)
function helperEntity(key, t, target) {
  if (t && t.entity_id) return t.entity_id;
  const [, dom, hid] = /^helper:([^:]+):(.*)$/.exec(key) || [];
  const k = Object.keys(target).find((x) => x.startsWith(`entity:${dom}.`) && target[x] && target[x].platform === dom && String(target[x].unique_id) === String(hid));
  return k ? k.slice(7) : null;
}

// (0.37.1, N07, N08, N49) What a step needs done before it, known when the plan is made, so the review shows it:
//  - a config to be saved that names a helper being made again, or a label being made again, `needs` that step:
//    should that one fail, the config isn't saved pointing at nothing (or at what has the id now);
//  - a helper being made again whose old entity id is another thing's now can't have it back (`idTaken`), so a
//    config naming that id would point at the other thing: it is listed to look at, not saved (`needs_id`);
//  - a config that isn't otherwise changed but names a label being made again is a step of its own (`relabel`):
//    if the label comes back under a new id, that one field gets it, on a fresh read, and nothing else is touched.
//  - (0.37.1, a second review: B3) a helper being updated is needed the same way: refused, what names it isn't saved
//    (it would run against the helper as it is, not as it was);
//  - an entity the snapshot had under an entity id that is another thing's now, or that has another entity id now
//    (renamed since), whether or not anything is made again: a config naming the old id would point at the other
//    thing, or at nothing. It is listed to look at, not saved (`needs_id`);
//  - an entity's, a device's or an area's labels need the labels made again among them (`labelNeeds`): one not put
//    back, its labels are left as they are (its other settings still go back).
function depend(steps, target, now, o = {}) {
  const labelMake = steps.filter((s) => s.kind === 'label' && s.how === 'make'), helperMake = steps.filter((s) => s.kind === 'helper' && s.how === 'make');
  const helperPut = steps.filter((s) => s.kind === 'helper' && (s.how === 'make' || s.how === 'update'));
  helperPut.forEach((s) => {
    s.entity = helperEntity(s.key, s.target, target);
    const there = s.how === 'make' && s.entity && now['entity:' + s.entity];
    // (what has its entity id now isn't it: it is gone)
    if (there) s.idTaken = s.entity;
  });
  // what the snapshot had under an entity id that isn't that thing's now
  const moved = new Set(), raw = o.raw || now;
  Object.entries(target).forEach(([key, t]) => {
    if (kindOf(key) !== 'entity' || !t || !t.platform || t.unique_id == null) return;
    // (0.37.1, a third review: 04) asked of what's there now as read: a renamed entity filed under its old key (so
    // its settings go back where it is) is still not at its old entity id
    const eid = key.slice(7), dom = domainOf(eid), n = raw[key];
    const it = (x) => !!x && x.platform === t.platform && x.unique_id != null && String(x.unique_id) === String(t.unique_id);
    if (n && it(n) && (!n.entity_id || n.entity_id === eid)) return;
    const elsewhere = o.ents ? sameIdentity(o.ents, dom, t.platform, t.unique_id).filter((e) => e.entity_id !== eid)
      : Object.keys(raw).filter((k) => kindOf(k) === 'entity' && k !== key && domainOf(k.slice(7)) === dom && it(raw[k]));
    // another thing has its entity id now, or it has another entity id now (one gone, with nothing at its id, is
    // made again or not; a config naming it names nothing either way)
    if ((n && !it(n)) || elsewhere.length) moved.add(eid);
  });
  const lids = new Map(labelMake.map((s) => [s.key.slice(6), s.key]));
  steps.filter((s) => CONFIGS.has(s.kind) && s.how === 'save').forEach((s) => {
    const cfg = s.target && s.target.cfg, own = s.key.slice(s.key.indexOf(':') + 1);
    const needs = labelsNamed(cfg).filter((l) => lids.has(l)).map((l) => lids.get(l)).concat(helperPut.filter((h) => h.entity && namesId(cfg, h.entity)).map((h) => h.key));
    if (needs.length) s.needs = needs;
    const taken = [...new Set(helperMake.filter((h) => h.idTaken && namesId(cfg, h.idTaken)).map((h) => h.idTaken).concat([...moved].filter((m) => m !== own && namesId(cfg, m))))];
    if (taken.length) Object.assign(s, { how: 'manual', why: 'needs_id', tick: false, ids: taken });
  });
  steps.filter((s) => (s.kind === 'entity' || s.kind === 'device' || s.kind === 'area') && s.target).forEach((s) => {
    const ln = (s.target.labels || []).filter((l) => lids.has(l)).map((l) => lids.get(l));
    if (ln.length) s.labelNeeds = ln;
  });
  if (!labelMake.length) return;
  // (0.37.1, a review: R12) the board's own data keyed by a label being made again (its functions, layouts, checks):
  // a step that puts it back needs the label (so it is never written under the old key), and where there is none
  // (it is the same now), one that moves what is there now to the label's new id, if it gets one
  ['board:data', 'board:checks'].forEach((key) => {
    const t = target[key], cur = now[key] || t;
    if (!t) return;
    const keysOf = (d) => (key === 'board:data' ? (d.functions || []).concat(Object.keys(d.layouts || {})) : Object.keys(d || {}));
    const named = [...new Set(keysOf(t).concat(keysOf(cur || {})))].filter((l) => lids.has(l));
    if (!named.length) return;
    const s = steps.find((x) => x.key === key);
    if (s) s.needs = [...new Set((s.needs || []).concat(named.map((l) => lids.get(l))))];
    else steps.push({ key, kind: 'board', change: 'label', how: 'relabel', name: restoreName(key, t), tick: true, target: t, now: now[key], needs: named.map((l) => lids.get(l)), labelIds: named });
  });
  const planned = new Set(steps.map((s) => s.key));
  Object.keys(now).filter((k) => CONFIGS.has(kindOf(k)) && !planned.has(k)).forEach((key) => {
    const named = labelsNamed(now[key] && now[key].cfg).filter((l) => lids.has(l));
    if (named.length) steps.push({ key, kind: kindOf(key), change: 'label', how: 'relabel', name: restoreName(key, now[key]), tick: true, target: target[key], now: now[key], needs: named.map((l) => lids.get(l)), labelIds: named });
  });
}

// ---- carrying it out. w: the write gateway; ctx: { setBoard(data), setChecks(byLabel) } for the board's own data.
// Returns { done: [key], failed: [{ key, name, error }], skipped: [key] (an entity's settings with nothing to put
// them on), made: { '<domain>:<old id>': new id } (helpers made again), wrote: { key: config as saved } }; one step
// failing doesn't stop the others.
async function restoreApply(steps, w, ctx = {}) {
  const done = [], failed = [], skipped = [], labels = {}, cats = {}, made = {}, notes = [], held = [], bad = new Set(), dead = new Set(), moved = new Map(), taken = new Set(), wrote = {};
  // (0.37.1, N08) a label that couldn't be made again isn't put on anything
  const mapLabels = (list) => (list || []).filter((l) => !dead.has(l)).map((l) => labels[l] || l);
  const mapCats = (c) => Object.fromEntries(Object.entries(c || {}).map(([s, id]) => [s, cats[s + ':' + id] || id]));
  const errOf = (e) => String((e && (e.message || e.code)) || e);
  for (const s of steps.filter((x) => x.tick)) {
    const t = s.target || {}, n = s.now || {}, id = s.key.slice(s.key.indexOf(':') + 1);
    try {
      if (s.how === 'manual') continue;
      // (0.37.1, N08, N49) what it needs wasn't put back (it failed, or came back under another entity id): this one
      // is left as it is and said, rather than saved naming a label that isn't there or an id that is another's
      // (0.37.1, a review: R5) put back, positively: one left unticked (or not handed over at all) isn't "not failed"
      const miss = (s.needs || []).filter((k) => bad.has(k) || !done.includes(k));
      if (miss.length) { held.push({ key: s.key, name: s.name, needs: miss }); continue; }
      if (s.how === 'relabel') {
        // only where the label came back under another id, only that field, on what is there now
        if (!s.labelIds.some((l) => labels[l] && labels[l] !== l)) { done.push(s.key); continue; }
        // (0.37.1, a review: R12) the board's own data: what is there now moves to the new id; a key the board has
        // already under the new id is left as it is, and said
        if (s.kind === 'board') {
          const map = Object.fromEntries(s.labelIds.filter((l) => labels[l] && labels[l] !== l).map((l) => [l, labels[l]]));
          const r = ctx.relabelBoard ? await ctx.relabelBoard(map, id) : null;
          if (r && (r.collisions || []).length) notes.push({ key: s.key, name: s.name, why: 'board_taken', id: r.collisions.join(', ') });
          done.push(s.key);
          continue;
        }
        const cur = ctx.readConfig ? await ctx.readConfig(s.kind, n.id) : n.cfg;
        const { cfg, tpl } = relabelConfig(cur, labels);
        if (tpl.length) notes.push({ key: s.key, name: s.name, why: 'label_template', labels: tpl });
        if (!same(cfg, cur)) await w.saveConfig(s.kind, n.id, cfg);
        done.push(s.key);
        continue;
      }
      // (0.37.1, N38) ctx.still(step): is what this goes over still what the plan read? No: it isn't written
      // (0.37.1, a fourth review: 03) and one the plan found gone is made again only where it is gone still: made again
      // since by someone else (the same id), it is left, and what needs it is held (it was saved over theirs)
      const over = s.now ? (CONFIGS.has(s.kind) || s.kind === 'helper') : (CONFIGS.has(s.kind) && s.how !== 'delete');
      if (ctx.still && over && !(await ctx.still(s))) throw s.now ? Object.assign(new Error('changed since it was reviewed'), { code: 'stale' }) : Object.assign(new Error('made again by someone else since it was reviewed, so it was left'), { code: 'taken' });
      if (s.kind === 'label') {
        const fields = { name: t.name, icon: t.icon || null, color: t.color || null, description: t.description || null };
        if (s.how === 'make') labels[id] = (await w.registry('label', 'create', fields)).label_id;
        else if (s.how === 'update') await w.registry('label', 'update', Object.assign({ label_id: id }, fields));
        else await w.registry('label', 'delete', { label_id: id });
      } else if (s.kind === 'category') {
        const [scope, cid] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
        if (s.how === 'make') cats[id] = (await w.registry('category', 'create', { scope, name: t.name, icon: t.icon || null })).category_id;
        else if (s.how === 'update') await w.registry('category', 'update', { scope, category_id: cid, name: t.name, icon: t.icon || null });
        else await w.registry('category', 'delete', { scope, category_id: cid });
      } else if (CONFIGS.has(s.kind)) {
        const it = s.how === 'delete' ? n : t;
        if (it.id == null) throw new Error('it has no id to be kept under');
        if (s.how === 'delete') await w.deleteConfig(s.kind, it.id);
        else {
          // (0.36.3, D04) a label made again under a new id: the config's targets and conditions naming it get the
          // new id (label_id, as Home Assistant types it); a template naming the old id is said, not rewritten
          const { cfg, tpl } = relabelConfig(it.cfg, labels);
          if (tpl.length) notes.push({ key: s.key, name: s.name, why: 'label_template', labels: tpl });
          await w.saveConfig(s.kind, it.id, cfg);
          // (0.37.1, a fourth review: 19) what was written, a label's new id in it: what reading it back compares with
          wrote[s.key] = cfg;
        }
      } else if (s.kind === 'helper') {
        const [dom, hid] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
        if (s.how === 'update') await w.helper(dom, 'update', Object.assign({}, t.cfg, { [dom + '_id']: hid }));
        else if (s.how === 'make') {
          const r = await w.helper(dom, 'create', Object.assign({}, t.cfg));
          if (r && r.id != null) made[dom + ':' + hid] = String(r.id);
          // (0.37.1, N49) its old entity id back at once, before anything that names it is saved. Taken by another
          // thing since: it keeps the id it was given, and what names the old one is left as it is
          if (s.entity) {
            const uid = made[dom + ':' + hid] || hid;
            const e = await w.find((x) => isIdentity(x, dom, dom, uid), 6000);
            if (e && e.entity_id !== s.entity) {
              const ok = await w.registry('entity', 'update', { entity_id: e.entity_id, new_entity_id: s.entity }, { optional: 'Home Assistant refuses an entity id already taken', fallback: false });
              if (ok === false) { bad.add(s.key); taken.add(s.entity); notes.push({ key: s.key, name: s.name, why: 'id_taken', id: s.entity, now: e.entity_id }); } else moved.set(e.entity_id, s.entity);
            } else if (!e) {
              // (0.37.1b5) made, but its entity wasn't there in time: what names it waits (held), and the row says why
              bad.add(s.key);
              notes.push({ key: s.key, name: s.name, why: 'entity_late', id: s.entity });
            }
          }
        }
        else await w.helper(dom, 'delete', { [dom + '_id']: hid });
      } else if (s.kind === 'entry') {
        // (0.36.8, C01) answered through the form's own fields: what Home Assistant keeps with them (a template's
        // template_type, a group's group_type, a threshold's empty limits) isn't a field, and the form refuses it
        if (s.how === 'options') await w.flowWrite(id, (schema) => entryAnswers(schema, t.options));
        else await w.deleteEntry(id);
      } else if (s.kind === 'entity') {
        // the entity now: by its id, or (made again) by what it's made from, which may have a new entity id
        // (0.22.2: renamed since, it's found under the snapshot's key with the id it has now)
        let eid = s.now ? (s.now.entity_id || id) : null;
        // gone: its settings go back on only when this restore made it again (what it's made from was put back)
        // (0.22.2: a scene made in the UI is the 'homeassistant' platform's, not 'scene''s: by the entity's domain)
        const edom = id.slice(0, id.indexOf('.')), cfgOwner = CONFIGS.has(edom) && (t.platform === edom || (edom === 'scene' && t.platform === 'homeassistant'));
        const owner = cfgOwner ? edom + ':' + id : 'helper:' + t.platform + ':' + t.unique_id;
        if (s.change === 'gone' && !done.includes(owner)) { skipped.push(s.key); continue; }
        if (!eid && t.platform) {
          const uid = made[t.platform + ':' + t.unique_id] || t.unique_id;
          const e = await w.find((x) => isIdentity(x, edom, t.platform, uid), 6000);
          // (given its old entity id back already, when what it's made from was made again)
          eid = e ? moved.get(e.entity_id) || e.entity_id : null;
        }
        // (not there, and nothing here made it again: there's nothing to put its settings on)
        if (!eid) { skipped.push(s.key); continue; }
        // labelled or filed since (not in the snapshot): only its labels and categories go
        // (0.37.1, a second review: H4) a label among them not made again (not ticked, or refused): its labels are left
        const lheld = (s.labelNeeds || []).filter((k) => !done.includes(k));
        if (lheld.length) notes.push({ key: s.key, name: s.name, why: 'labels_held', id: lheld.map((k) => k.slice(6)).join(', ') });
        const fields = (s.target ? REG.entity : ['labels', 'categories']).filter((f) => !(lheld.length && f === 'labels'));
        const want = pick(s.target ? t : null, fields), cur = pick(s.now, fields);
        if (want.labels) want.labels = mapLabels(want.labels);
        if (want.categories) {
          // Home Assistant keeps the scopes an update doesn't name: one to take off is named with null
          const c = mapCats(want.categories);
          Object.keys(cur.categories || {}).forEach((sc) => { if (!(sc in c)) c[sc] = null; });
          want.categories = c;
        }
        const msg = { entity_id: eid };
        fields.forEach((f) => { if (!s.now || !same(want[f], cur[f])) msg[f] = want[f]; });
        // made again with another id: it gets the snapshot's back (one renamed since keeps the id it has now)
        if (!s.now && eid !== id && s.target && !taken.has(id)) msg.new_entity_id = id;
        if (Object.keys(msg).length > 1) {
          // (an entity id taken since by another: its settings go back on under the id it has now)
          if (msg.new_entity_id) {
            const ok = await w.registry('entity', 'update', msg, { optional: 'Home Assistant refuses an entity id already taken', fallback: false });
            if (ok === false) { delete msg.new_entity_id; await w.registry('entity', 'update', msg); }
          } else await w.registry('entity', 'update', msg);
        }
      } else if (s.kind === 'device' || s.kind === 'area') {
        const lheld = (s.labelNeeds || []).filter((k) => !done.includes(k));
        if (lheld.length) { notes.push({ key: s.key, name: s.name, why: 'labels_held', id: lheld.map((k) => k.slice(6)).join(', ') }); skipped.push(s.key); continue; }
        const want = s.target ? pick(t, REG[s.kind]) : { labels: [] };
        want.labels = mapLabels(want.labels);
        await w.registry(s.kind, 'update', Object.assign({ [s.kind + '_id']: id }, want));
      } else if (s.kind === 'board') {
        // (0.37.1, a second review: H4) a key moved to a label's new id where the data already has one under that id: both
        // are left where they are (nothing is lost), and said
        const taken = [];
        const moveKeys = (obj) => {
          const out = {}, src = obj || {};
          Object.keys(src).forEach((l) => { const to = labels[l] || l; if (to !== l && to in src) taken.push(l); });
          Object.entries(src).forEach(([l, v]) => { const to = labels[l] && !taken.includes(l) ? labels[l] : l; if (!(to in out)) out[to] = v; });
          return out;
        };
        if (id === 'data') {
          const layouts = moveKeys(t.layouts);
          const fns = [...new Set((t.functions || []).map((l) => (labels[l] && !taken.includes(l) ? labels[l] : l)))];
          if (ctx.setBoard) await ctx.setBoard({ functions: fns, layouts });
        } else if (ctx.setChecks) {
          await ctx.setChecks(moveKeys(t));
        }
        if (taken.length) notes.push({ key: s.key, name: s.name, why: 'board_taken', id: [...new Set(taken)].join(', ') });
      }
      done.push(s.key);
    } catch (e) {
      // (0.22.2) no snapshot, or not allowed in this mode: the rest would fail the same way; nothing more is changed
      if (e && FATAL.has(e.code)) throw e;
      // (0.37.1) no answer is not a no: the write may have been made (unsure), and is said apart
      failed.push({ key: s.key, name: s.name, error: errOf(e), unsure: isUnsure(e), code: (e && e.code) || null });
      bad.add(s.key);
      if (s.kind === 'label' && s.how === 'make') dead.add(s.key.slice(6));
    }
  }
  return { done, failed, skipped, made, notes, held, wrote };
}

// (0.37.1) What a restore came to, a row for each thing it was asked to do: `done`; `not` (Home Assistant said why);
// `unknown` (no answer came, so it may have been made); `skipped` (nothing there to put its settings on). For the
// result dialog, where a toast named the first three that failed.
function restoreResult(steps, res) {
  const failed = new Map((res.failed || []).map((f) => [f.key, f])), done = new Set(res.done || []), skipped = new Set(res.skipped || []);
  const notes = new Map((res.notes || []).map((n) => [n.key, n])), held = new Map((res.held || []).map((h) => [h.key, h])), names = new Map(steps.map((s) => [s.key, s.name]));
  return steps.filter((s) => s.tick && s.how !== 'manual').map((s) => {
    const f = failed.get(s.key), h = held.get(s.key), n = notes.get(s.key);
    const state = f ? (f.unsure ? 'unknown' : 'not') : h ? 'held' : skipped.has(s.key) ? 'skipped' : done.has(s.key) ? 'done' : 'not';
    return { key: s.key, name: s.name, kind: s.kind, state, why: f ? f.error : '', note: n ? n.why : '', needs: h ? h.needs.map((k) => names.get(k) || k) : [], id: n && n.id, now: n && n.now };
  });
}
// ... looked at again, by reading only: `plan` is the same target planned against what is there now, so a row whose
// key it no longer lists is as it should be (done, `checked`), and one it lists is not (an unknown one is now known:
// not done). Rows already done are left as they are.
// (0.37.1, a review: R4) one it lists to look at by hand is not done either: it still differs
function restoreRecheck(rows, plan) {
  const still = new Set(plan.map((s) => s.key));
  return rows.map((r) => (r.state === 'done' ? r : Object.assign({}, r, { state: still.has(r.key) ? (r.state === 'skipped' || r.state === 'held' ? r.state : 'not') : 'done', checked: true })));
}

// (0.36.8, C01) a setup-flow helper's stored options as answers to its options form: only the fields the form has (a
// folded section's under the section's name, as Home Assistant keeps them, or at the top for an older entry), and no
// empty one; Home Assistant clears an optional field left out, so a setting that was empty comes back empty
function entryAnswers(schema, options) {
  const opts = options && typeof options === 'object' ? options : {}, out = {};
  const has = (v) => v !== undefined && v !== null;
  (schema || []).forEach((f) => {
    if (!f || !f.name) return;
    if (f.type === 'expandable' && Array.isArray(f.schema)) {
      const sec = opts[f.name] && typeof opts[f.name] === 'object' ? opts[f.name] : {}, inner = {};
      f.schema.forEach((x) => { if (!x || !x.name) return; const v = has(sec[x.name]) ? sec[x.name] : opts[x.name]; if (has(v)) inner[x.name] = v; });
      if (Object.keys(inner).length) out[f.name] = inner;
    } else if (has(opts[f.name])) out[f.name] = opts[f.name];
  });
  return out;
}

// (0.36.3, D04) a config with the labels made again under new ids put in where Home Assistant types a label (label_id,
// one or a list); templates are left as written, and the old ids they quote are listed. → { cfg, tpl: [old id] }
function relabelConfig(cfg, labels) {
  const old = Object.keys(labels || {}).filter((k) => labels[k] && labels[k] !== k);
  if (!old.length || !cfg) return { cfg, tpl: [] };
  const tpl = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v === 'string') { if (/\{[{%]/.test(v)) old.forEach((o) => { if (new RegExp(`(['"])${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`).test(v)) tpl.add(o); }); return v; }
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (k === 'label_id') return [k, Array.isArray(x) ? x.map((y) => labels[y] || y) : (typeof x === 'string' && labels[x]) || x];
      return [k, walk(x)];
    }));
  };
  return { cfg: walk(cfg), tpl: [...tpl] };
}

// (0.36.3, D37) what a reviewed plan's ticked steps expected to find, against what's there now (read just before
// carrying it out): the keys changed since the review (a config edited, an entity id used by another, an item gone or
// made). The plan isn't carried out while any are
function restoreStale(steps, now) {
  const fresh = renamedSince(Object.fromEntries(steps.filter((s) => s.target).map((s) => [s.key, s.target])), now);
  return steps.filter((s) => s.tick && !same(s.now == null ? null : s.now, fresh[s.key] == null ? null : fresh[s.key])).map((s) => s.key);
}

module.exports = { restoreName, restorePlan, labelsNamed, restoreApply, restoreResult, restoreRecheck, entryAnswers, relabelConfig, restoreStale };
