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

import { canon } from './constants.js';

const KINDS = ['label', 'category', 'automation', 'script', 'scene', 'helper', 'entry', 'entity', 'device', 'area', 'board'];
const CONFIGS = new Set(['automation', 'script', 'scene']);
// a write refused for one of these refuses every write after it: the batch stops
const FATAL = new Set(['no_snapshot', 'not_allowed']);

const same = (a, b) => canon(a) === canon(b);
const kindOf = (key) => key.split(':', 1)[0];

// an item's name for people
export function restoreName(key, item) {
  const it = item || {}, cfg = it.cfg || {};
  return String(cfg.alias || cfg.name || it.name || it.title || it.entity_id || key.slice(key.indexOf(':') + 1));
}

// the registry fields a restore puts back
const REG = { entity: ['name', 'icon', 'area_id', 'labels', 'categories'], device: ['labels', 'name_by_user', 'area_id'], area: ['labels'] };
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
    if (kind === 'entity') return !!t.platform && t.unique_id != null && t.platform === n.platform && String(t.unique_id) === String(n.unique_id);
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

// ---- the plan: [{ key, kind, change: 'changed' | 'gone' | 'added', how, name, tick, target, now }]
//   how: 'save' (a config), 'make' (a helper made again), 'update', 'delete', 'options' (a setup-flow helper's
//   settings), 'registry', 'board', 'manual' (with why)
export function restorePlan(target, now) {
  const steps = [];
  now = renamedSince(target, now);
  const keys = [...new Set([...Object.keys(target), ...Object.keys(now)])].filter((k) => KINDS.includes(kindOf(k)));
  for (const key of keys) {
    const kind = kindOf(key), t = target[key], n = now[key];
    const step = (change, how, extra = {}) => steps.push(Object.assign({ key, kind, change, how, name: restoreName(key, t || n), tick: change !== 'added' && how !== 'manual', target: t, now: n }, extra));
    if (kind === 'entity' || kind === 'device' || kind === 'area') {
      const f = REG[kind], a = pick(t, f), b = pick(n, f);
      const tags = ['labels', 'categories'];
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
  // in the order they're carried out: labels and categories first (what's made again gets a new id the rest use),
  // then configs and helpers, settings, the registries, the board's data, and what was added since last
  const rank = (s) => (s.change === 'added' && s.how === 'delete' ? 20 + (s.kind === 'label' || s.kind === 'category' ? 1 : 0) : KINDS.indexOf(s.kind));
  return steps.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// ---- filter a whole-home restore plan down to one function's label (0.24.0): every item labelled with `label` in
// either the snapshot or now, plus its config, helper, setup-flow entry, categories, and the function's own layout
// and checks when those changed
export function restoreScope(steps, target, now, label, opt = {}) {
  if (!label) return steps;
  const cur = renamedSince(target, now);
  const ents = new Set(), devs = new Set(), areas = new Set(), helpers = new Set(), entries = new Set(), cats = new Set();
  const addEnt = (it, fallbackId) => {
    if (!it) return;
    if (fallbackId) ents.add(fallbackId);
    if (it.entity_id) ents.add(it.entity_id);
    if (it.platform && it.unique_id != null) helpers.add('helper:' + it.platform + ':' + it.unique_id);
    if (it.config_entry_id) entries.add('entry:' + it.config_entry_id);
    Object.entries(it.categories || {}).forEach(([sc, cid]) => { if (cid) cats.add('category:' + sc + ':' + cid); });
  };
  const has = (x) => !!(x && Array.isArray(x.labels) && x.labels.includes(label));
  const allKeys = new Set([...Object.keys(target), ...Object.keys(cur)]);
  for (const k of allKeys) {
    const kind = kindOf(k), t = target[k], n = cur[k];
    if (kind === 'entity' && (has(t) || has(n))) {
      addEnt(t, k.slice(7));
      addEnt(n, k.slice(7));
    } else if (kind === 'device' && (has(t) || has(n))) devs.add(k);
    else if (kind === 'area' && (has(t) || has(n))) areas.add(k);
  }
  for (const e of opt.ents || []) if (has(e)) addEnt(e, e.entity_id);
  for (const bd of [target['board:data'], cur['board:data']]) {
    const lc = bd && bd.layouts && bd.layouts[label] && bd.layouts[label].categories;
    if (lc) Object.entries(lc).forEach(([sc, cid]) => { if (cid) cats.add('category:' + sc + ':' + cid); });
  }
  // Registry labels can change between snapshots. Collect other owners on both sides, including
  // sibling entities sharing an entry or category. Keep the original whole-home plan independent.
  const owners = new Map();
  const mark = (key, other) => {
    if (!owners.has(key)) owners.set(key, new Set());
    for (const id of other) owners.get(key).add(id);
  };
  const collect = (key, it) => {
    if (!it) return;
    const other = (it.labels || []).filter((id) => id !== label);
    if (other.length) mark(key, other);
    if (!key.startsWith('entity:')) return;
    if (other.length && it.platform && it.unique_id != null) mark('helper:' + it.platform + ':' + it.unique_id, other);
    if (has(it) && !other.length) return;
    if (it.config_entry_id) mark('entry:' + it.config_entry_id, other);
    for (const [scope, id] of Object.entries(it.categories || {})) {
      if (id) mark('category:' + scope + ':' + id, other);
    }
  };
  for (const k of allKeys) {
    if (!/^(entity|device|area):/.test(k)) continue;
    collect(k, target[k]);
    collect(k, cur[k]);
  }
  for (const e of opt.ents || []) collect('entity:' + e.entity_id, e);
  for (const bd of [target['board:data'], cur['board:data']]) {
    for (const [fn, layout] of Object.entries(bd?.layouts || {})) {
      if (fn === label) continue;
      for (const [scope, id] of Object.entries(layout?.categories || {})) {
        if (id) mark('category:' + scope + ':' + id, [fn]);
      }
    }
  }
  return steps.filter((s) => {
    if (s.kind === 'label') return s.key === 'label:' + label;
    if (s.kind === 'category') return cats.has(s.key);
    if (CONFIGS.has(s.kind)) {
      const eid = s.key.slice(s.key.indexOf(':') + 1);
      return ents.has(eid) || !!(s.target && ents.has(s.target.entity_id)) || !!(s.now && ents.has(s.now.entity_id));
    }
    if (s.kind === 'helper') return helpers.has(s.key);
    if (s.kind === 'entry') return entries.has(s.key);
    if (s.kind === 'entity') return ents.has(s.key.slice(7));
    if (s.kind === 'device') return devs.has(s.key);
    if (s.kind === 'area') return areas.has(s.key);
    if (s.kind === 'board') {
      if (s.key === 'board:data') {
        const td = target['board:data'] || {}, nd = cur['board:data'] || {};
        return !same((td.layouts || {})[label] || null, (nd.layouts || {})[label] || null)
          || (td.functions || []).includes(label) !== (nd.functions || []).includes(label);
      }
      if (s.key === 'board:checks') {
        const tc = target['board:checks'] || {}, nc = cur['board:checks'] || {};
        return !same(tc[label] || [], nc[label] || []);
      }
    }
    return false;
  }).map((s) => {
    const key = CONFIGS.has(s.kind) ? 'entity:' + s.key.slice(s.key.indexOf(':') + 1) : s.key;
    const shared = owners.get(key);
    return shared ? { ...s, tick: false, shared: [...shared] } : { ...s };
  });
}

// ---- carrying it out. w: the write gateway; ctx: { setBoard(data), setChecks(byLabel) } for the board's own data.
// Returns { done: [key], failed: [{ key, name, error }], skipped: [key] (an entity's settings with nothing to put
// them on), made: { '<domain>:<old id>': new id } (helpers made again) }; one step failing doesn't stop the others.
export async function restoreApply(steps, w, ctx = {}) {
  const done = [], failed = [], skipped = [], labels = {}, cats = {}, made = {};
  const mapLabels = (list) => (list || []).map((l) => labels[l] || l);
  const mapCats = (c) => Object.fromEntries(Object.entries(c || {}).map(([s, id]) => [s, cats[s + ':' + id] || id]));
  const errOf = (e) => String((e && (e.message || e.code)) || e);
  for (const s of steps.filter((x) => x.tick)) {
    const t = s.target || {}, n = s.now || {}, id = s.key.slice(s.key.indexOf(':') + 1);
    try {
      if (s.how === 'manual') continue;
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
        else await w.saveConfig(s.kind, it.id, it.cfg);
      } else if (s.kind === 'helper') {
        const [dom, hid] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
        if (s.how === 'update') await w.helper(dom, 'update', Object.assign({}, t.cfg, { [dom + '_id']: hid }));
        else if (s.how === 'make') { const r = await w.helper(dom, 'create', Object.assign({}, t.cfg)); if (r && r.id != null) made[dom + ':' + hid] = String(r.id); }
        else await w.helper(dom, 'delete', { [dom + '_id']: hid });
      } else if (s.kind === 'entry') {
        if (s.how === 'options') await w.flowWrite(id, Object.assign({}, t.options));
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
          const e = await w.find((x) => x.platform === t.platform && String(x.unique_id) === String(uid), 6000);
          eid = e ? e.entity_id : null;
        }
        // (not there, and nothing here made it again: there's nothing to put its settings on)
        if (!eid) { skipped.push(s.key); continue; }
        // labelled or filed since (not in the snapshot): only its labels and categories go
        const fields = s.target ? REG.entity : ['labels', 'categories'];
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
        if (!s.now && eid !== id && s.target) msg.new_entity_id = id;
        if (Object.keys(msg).length > 1) {
          // (an entity id taken since by another: its settings go back on under the id it has now)
          if (msg.new_entity_id) {
            const ok = await w.registry('entity', 'update', msg, { optional: 'Home Assistant refuses an entity id already taken', fallback: false });
            if (ok === false) { delete msg.new_entity_id; await w.registry('entity', 'update', msg); }
          } else await w.registry('entity', 'update', msg);
        }
      } else if (s.kind === 'device' || s.kind === 'area') {
        const want = s.target ? pick(t, REG[s.kind]) : { labels: [] };
        want.labels = mapLabels(want.labels);
        await w.registry(s.kind, 'update', Object.assign({ [s.kind + '_id']: id }, want));
      } else if (s.kind === 'board') {
        if (id === 'data') {
          const fns = (t.functions || []).map((l) => labels[l] || l);
          const layouts = Object.fromEntries(Object.entries(t.layouts || {}).map(([l, v]) => [labels[l] || l, v]));
          if (ctx.setBoard) await ctx.setBoard({ functions: fns, layouts });
        } else if (ctx.setChecks) {
          await ctx.setChecks(Object.fromEntries(Object.entries(t || {}).map(([l, v]) => [labels[l] || l, v])));
        }
      }
      done.push(s.key);
    } catch (e) {
      // (0.22.2) no snapshot, or not allowed in this mode: the rest would fail the same way; nothing more is changed
      if (e && FATAL.has(e.code)) throw e;
      failed.push({ key: s.key, name: s.name, error: errOf(e) });
    }
  }
  return { done, failed, skipped, made };
}
