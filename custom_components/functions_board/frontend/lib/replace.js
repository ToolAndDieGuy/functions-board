// Replace Entity / Device (0.20.0): pure, boundary-safe replacement engine for Home Assistant configs,
// Jinja templates, board layouts, and saved sandbox checks, plus smart device entity mapping.

import { canon } from './constants.js';
import { isRule } from './sandbox/rules.js';

const ENT_ID_RE = /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/;
const REGID_RE = /^[0-9a-f]{32}$/;
const ROOT_SKIP_KEYS = new Set(['id', 'alias', 'description']);

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cleanEntityMap(entityMap) {
  const out = {};
  Object.entries(entityMap || {}).forEach(([k, v]) => {
    const a = String(k || '').trim(), b = String(v || '').trim();
    if ((ENT_ID_RE.test(a) || REGID_RE.test(a)) && (ENT_ID_RE.test(b) || REGID_RE.test(b)) && a !== b) out[a] = b;
  });
  return out;
}

function cleanDeviceMap(deviceMap) {
  const out = {};
  Object.entries(deviceMap || {}).forEach(([k, v]) => {
    const a = String(k || '').trim(), b = String(v || '').trim();
    if (a && b && a !== b) out[a] = b;
  });
  return out;
}

// Single-pass, token-boundary-safe replacement of entity IDs inside any string (bare ID, comma list, or Jinja template).
// Matches exact tokens and `states.<domain>.<object_id>` while never corrupting prefix/suffix, uppercase, path, or host matches.
export function replaceInText(text, entityMap) {
  if (typeof text !== 'string' || !text) return { value: text, count: 0 };
  const map = cleanEntityMap(entityMap);
  const keys = Object.keys(map);
  if (!keys.length) return { value: text, count: 0 };
  keys.sort((a, b) => b.length - a.length);
  const idPat = keys.map(escRe).join('|');
  const re = new RegExp(`(^|[^a-zA-Z0-9_.])(?:states\\.(${idPat})(?![a-zA-Z0-9_])|(${idPat})(?![a-zA-Z0-9_]|\\.[a-zA-Z0-9_]))`, 'g');
  let count = 0;
  let value = text.replace(re, (m, pfx, sId, bareId) => {
    count += 1;
    return sId ? `${pfx}states.${map[sId]}` : pfx + map[bareId];
  });
  // 0.20.1: the subscript form, states.sensor['kitchen'] (or "kitchen"), as Home Assistant's templates allow
  const ents = keys.filter((k) => ENT_ID_RE.test(k));
  if (ents.length) {
    const sub = new RegExp(`(^|[^a-zA-Z0-9_.])states\\.([a-z_][a-z0-9_]*)\\[\\s*(['"])([a-z0-9_]+)\\3\\s*\\]`, 'g');
    value = value.replace(sub, (m, pfx, dom, q, obj) => {
      const to = map[dom + '.' + obj];
      if (!to || !ENT_ID_RE.test(to)) return m;
      count += 1;
      const [nd, no] = to.split('.');
      return `${pfx}states.${nd}[${q}${no}${q}]`;
    });
  }
  return { value, count };
}

// Deep-clone and rewrite an automation, script, or helper config object, counting entity and device hits and noting top-level sections.
// (0.37.3) hits: every place it is found, { at: the place's key, path, kind: 'entity' | 'device' | 'key' } (a key: a
// scene's entity written as a key); opts.only (a Set of those keys): only these places are changed, the rest are left
// naming the old one (Replace's Choose places). Counts and sections are of the places changed.
export const placeKey = (path) => JSON.stringify(path);
export function replaceInConfig(cfg, entityMap, deviceMap, opts) {
  const mergedEm = opts && opts.regMap ? Object.assign({}, entityMap, opts.regMap) : entityMap;
  const em = cleanEntityMap(mergedEm), dm = cleanDeviceMap(deviceMap);
  const unmapped = opts && opts.unmappedEntities ? new Set(opts.unmappedEntities) : null;
  let entityHits = 0, deviceHits = 0;
  const places = new Set(), conflicts = [], hits = [];
  const only = opts && opts.only instanceof Set ? opts.only : null;
  const hasEm = Object.keys(em).length > 0, hasDm = Object.keys(dm).length > 0;
  if (!cfg || typeof cfg !== 'object' || (!hasEm && !hasDm)) {
    return { config: cfg, changed: false, entityHits: 0, deviceHits: 0, places: [], conflicts: [], hits: [] };
  }
  // a place found: noted, and changed unless it is one left out
  const take = (path, kind) => { const at = placeKey(path); hits.push({ at, path, kind }); return !only || only.has(at); };
  const walk = (v, depth, topKey, propKey, path) => {
    if (typeof v === 'string') {
      if (hasDm && propKey === 'device_id' && dm[v]) {
        if (!take(path, 'device')) return v;
        deviceHits += 1;
        if (topKey) places.add(topKey);
        return dm[v];
      }
      if (hasEm) {
        const r = replaceInText(v, em);
        if (r.count) {
          if (!take(path, 'entity')) return v;
          entityHits += r.count;
          if (topKey) places.add(topKey);
          return r.value;
        }
      }
      return v;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, depth + 1, topKey, propKey === 'device_id' ? 'device_id' : null, path.concat(i)));
    if (v && typeof v === 'object') {
      const out = {};
      const skipDev = !!(unmapped && unmapped.size && v.device_id && dm[v.device_id] && typeof v.entity_id === 'string' && unmapped.has(v.entity_id.trim()));
      Object.entries(v).forEach(([k, val]) => {
        if (depth === 0 && ROOT_SKIP_KEYS.has(k)) { out[k] = val; return; }
        if (propKey === 'use_blueprint' && k === 'path') { out[k] = val; return; }
        if (k === 'device_id' && skipDev) { out[k] = val; return; }
        const tk = depth === 0 ? k : topKey;
        const nk = depth > 0 && hasEm && ENT_ID_RE.test(k) && em[k] && take(path.concat(k), 'key') ? em[k] : k;
        if (nk !== k) {
          entityHits += 1;
          if (tk) places.add(tk);
        }
        const nextVal = walk(val, depth + 1, tk, k, path.concat(k));
        // (0.36.3, D06) two keys become one (a scene's light.a and light.b, replacing a with b): with different
        // values one would be lost, so it's a conflict the review shows and the write refuses; alike, they're one
        if (nk in out && canon(out[nk]) !== canon(nextVal)) conflicts.push({ key: nk, place: tk || nk });
        if (!(nk in out) || nk === k) out[nk] = nextVal;
      });
      return out;
    }
    return v;
  };
  const config = walk(cfg, 0, null, null, []);
  return { config, changed: entityHits > 0 || deviceHits > 0, entityHits, deviceHits, places: [...places], conflicts, hits };
}

// (0.37.1, a second review: B4) the change from `from` to `to`, made on `now` (what is there now) only where `now` is
// still as `from` had it: a box moved, a check added or edited by another board since is kept. Things with an id in a
// list are matched by it; other lists go whole. → { value, kept: how many places were left as they are now }
export function mergeOnto(now, from, to) {
  let kept = 0;
  const same = (a, b) => canon(a) === canon(b), obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const byId = (a) => Array.isArray(a) && a.every((x) => obj(x) && x.id != null);
  const go = (n, f, t) => {
    if (same(f, t) || same(n, t)) return n;
    if (same(n, f)) return t;
    if (byId(n) && byId(f) && byId(t)) {
      const fm = new Map(f.map((x) => [x.id, x])), tm = new Map(t.map((x) => [x.id, x])), out = [];
      n.forEach((x) => { const v = go(x, fm.get(x.id), tm.get(x.id)); if (v !== undefined) out.push(v); });
      t.forEach((x) => { if (!fm.has(x.id) && !n.some((y) => y.id === x.id)) out.push(x); });
      return out;
    }
    if (obj(n) && obj(f) && obj(t)) {
      const out = Object.assign({}, n);
      new Set([...Object.keys(f), ...Object.keys(t)]).forEach((k) => { const v = go(n[k], f[k], t[k]); if (v === undefined) delete out[k]; else out[k] = v; });
      return out;
    }
    kept += 1;
    return n;
  };
  return { value: go(now, from, to), kept };
}

// Remap a function's layout (node positions, keep/paused lists, builder specs, saved test tools, and stale problem dismissals).
export function replaceInLayout(layout, entityMap, deviceMap) {
  if (!layout || typeof layout !== 'object') return { layout, changed: false };
  const em = cleanEntityMap(entityMap), dm = cleanDeviceMap(deviceMap);
  const keyMap = Object.assign({}, em);
  Object.entries(dm).forEach(([o, n]) => { keyMap['device:' + o] = 'device:' + n; });
  if (!Object.keys(keyMap).length) return { layout, changed: false };

  const out = JSON.parse(JSON.stringify(layout));
  let changed = false;

  if (out.nodes && typeof out.nodes === 'object') {
    const nextNodes = {};
    Object.entries(out.nodes).forEach(([k, pos]) => {
      const nk = keyMap[k] || k;
      if (nk !== k) changed = true;
      if (!(nk in nextNodes) || nk === k) nextNodes[nk] = pos;
    });
    out.nodes = nextNodes;
  }

  if (Array.isArray(out.keep)) {
    const nextKeep = [], seenKeep = new Set();
    out.keep.forEach((k) => {
      const nk = keyMap[k] || k;
      if (nk !== k) changed = true;
      if (!seenKeep.has(nk)) { seenKeep.add(nk); nextKeep.push(nk); }
      else changed = true;
    });
    out.keep = nextKeep;
  }

  if (out.builders && typeof out.builders === 'object') {
    const nextBuilders = {};
    Object.entries(out.builders).forEach(([k, spec]) => {
      const nk = keyMap[k] || k;
      if (nk !== k) changed = true;
      const r = replaceInConfig(spec, em, dm);
      if (r.changed) changed = true;
      if (!(nk in nextBuilders) || nk === k) nextBuilders[nk] = r.config;
    });
    out.builders = nextBuilders;
  }

  // (0.37.1b5) a device's id where it's in a text of the layout's own: a pin's identity (`device:<id>`, `device_id|<id>`)
  // and a test button's or a monitor's target (a device box's key)
  const devIds = Object.keys(dm).sort((a, b) => b.length - a.length);
  const devRe = devIds.length ? new RegExp(`(^|[^a-zA-Z0-9_])(${devIds.map(escRe).join('|')})(?![a-zA-Z0-9_])`, 'g') : null;
  const devText = (x) => (typeof x === 'string' && devRe ? x.replace(devRe, (m, pfx, id) => pfx + dm[id]) : x);
  if (Array.isArray(out.tools)) {
    out.tools = out.tools.map((t) => {
      const r = replaceInConfig(t, em, dm), c = r.config;
      if (r.changed) changed = true;
      if (!c || typeof c !== 'object') return c;
      const tgt = c.target, ttgt = c.test && c.test.target;
      if (typeof tgt === 'string' && devText(tgt) !== tgt) { c.target = devText(tgt); changed = true; }
      if (typeof ttgt === 'string' && devText(ttgt) !== ttgt) { c.test = Object.assign({}, c.test, { target: devText(ttgt) }); changed = true; }
      return c;
    });
  }

  // (0.36.3, D05) the newer places a layout names a piece: Tune's pins (and their identity, which names what a step acts
  // on), the function editor's presets, and sections (their members and their own places)
  const sig = (x) => (typeof x === 'string' ? devText(replaceInText(x, em).value) : x);
  const pinK = (p) => {
    if (!p || typeof p !== 'object') return p;
    const nk = keyMap[p.k] || p.k, ns = sig(p.sig);
    if (nk !== p.k || ns !== p.sig) changed = true;
    return Object.assign({}, p, { k: nk }, p.sig !== undefined ? { sig: ns } : {});
  };
  if (Array.isArray(out.pins)) out.pins = out.pins.map(pinK);
  if (out.panel && Array.isArray(out.panel.presets)) {
    out.panel.presets = out.panel.presets.map((pr) => (pr && Array.isArray(pr.vals) ? Object.assign({}, pr, { vals: pr.vals.map(pinK) }) : pr));
  }
  if (Array.isArray(out.frames)) {
    out.frames = out.frames.map((f) => {
      if (!f || !f.section) return f;
      const sec = Object.assign({}, f.section);
      if (Array.isArray(sec.members)) {
        const seen = new Set();
        sec.members = sec.members.map((k) => { const nk = keyMap[k] || k; if (nk !== k) changed = true; return nk; }).filter((k) => (seen.has(k) ? false : seen.add(k)));
      }
      if (sec.view && sec.view.nodes && typeof sec.view.nodes === 'object') {
        const nn = {};
        Object.entries(sec.view.nodes).forEach(([k, pos]) => { const nk = keyMap[k] || k; if (nk !== k) changed = true; if (!(nk in nn) || nk === k) nn[nk] = pos; });
        sec.view = Object.assign({}, sec.view, { nodes: nn });
      }
      return Object.assign({}, f, { section: sec });
    });
  }

  if (Array.isArray(out.dismissed)) {
    const before = out.dismissed.length;
    out.dismissed = out.dismissed.filter((d) => {
      if (!d || typeof d.k !== 'string') return true;
      const idx = d.k.indexOf('|');
      const ref = idx >= 0 ? d.k.slice(idx + 1) : d.k;
      return !keyMap[ref];
    });
    if (out.dismissed.length !== before) changed = true;
  }

  return { layout: out, changed };
}

function sortDeep(x) {
  if (Array.isArray(x)) return x.map(sortDeep);
  if (x && typeof x === 'object') {
    const out = {};
    Object.keys(x).sort().forEach((k) => { out[k] = sortDeep(x[k]); });
    return out;
  }
  return x;
}

// the steps of a saved check whose id names an entity
const STEP_ENTITY = new Set(['set', 'calendar', 'behave', 'run']);

// Remap saved sandbox checks (start states, items, steps, and expectations).
export function replaceInChecks(checks, entityMap, deviceMap) {
  if (!Array.isArray(checks) || !checks.length) return { checks, changed: false };
  const em = cleanEntityMap(entityMap), dm = cleanDeviceMap(deviceMap);
  if (!Object.keys(em).length && !Object.keys(dm).length) return { checks, changed: false };
  let changed = false;
  // (0.37.2, N17) a check that holds both the old and the new one would be made one with two different starting
  // states, or two expectations of one entity that differ: it isn't rewritten (the new one's start silently won and
  // the old one's expectation was moved onto it), and it's said: { id, name, keys }
  const conflicts = [];
  const clash = (c) => {
    const keys = new Set(), start = c.start && typeof c.start === 'object' ? c.start : {};
    Object.keys(start).forEach((k) => { const nk = em[k]; if (nk && nk !== k && nk in start && JSON.stringify(start[nk]) !== JSON.stringify(start[k])) keys.add(nk); });
    const exp = new Map();
    (Array.isArray(c.expect) ? c.expect : []).forEach((x) => {
      if (!x || typeof x !== 'object' || !x.id) return;
      // a rule is about two things: made one, it would say a thing must not be so while it is so
      // (0.39.0b3: unless its halves are two things of that one entity: its state and an attribute, or two attributes)
      if (isRule(x)) { const [a, b] = [em[x.id] || x.id, em[x.other] || x.other]; if (a === b && (x.attr || '') === (x.otherAttr || '')) keys.add(a); return; }
      // (0.37.1b5) ran, didn't run and stopped are one question of a run, asked two ways: one of them each
      // (0.39.0b3) ... and each attribute of an entity is a question of its own
      const kind = x.k === 'state' ? 'state' : x.k === 'attr' ? 'attr:' + x.attr : 'run';
      const k = (em[x.id] || x.id) + '|' + kind, was = exp.get(k);
      if (was && (was.state !== x.state || was.k !== x.k)) keys.add(em[x.id] || x.id);
      if (!was) exp.set(k, x);
    });
    return [...keys];
  };
  const next = checks.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const keys = clash(c);
    if (keys.length) { conflicts.push({ id: c.id, name: c.name, keys }); return c; }
    const copy = JSON.parse(JSON.stringify(c));
    if (copy.start && typeof copy.start === 'object') {
      const ns = {};
      Object.entries(copy.start).forEach(([k, v]) => {
        const nk = em[k] || k;
        if (nk !== k) changed = true;
        let nv = v;
        if (v && typeof v === 'object' && v.attributes && typeof v.attributes === 'object') {
          const ar = replaceInConfig({ _: v.attributes }, em, dm);
          if (ar.changed) { changed = true; nv = Object.assign({}, v, { attributes: ar.config._ }); }
        }
        if (!(nk in ns) || nk === k) ns[nk] = nv;
      });
      copy.start = ns;
    }
    if (Array.isArray(copy.items)) {
      const nextItems = [], seenItems = new Set();
      copy.items.forEach((k) => {
        const nk = em[k] || k;
        if (nk !== k) changed = true;
        if (!seenItems.has(nk)) { seenItems.add(nk); nextItems.push(nk); }
        else changed = true;
      });
      copy.items = nextItems;
    }
    if (Array.isArray(copy.steps)) {
      copy.steps = copy.steps.map((s) => {
        if (!s || typeof s !== 'object') return s;
        // (rc21) only where a step's id is an entity's: a webhook's id (or a Z-Wave value's) that reads like the old
        // entity's is its own and stays
        if (STEP_ENTITY.has(s.op) && s.id && em[s.id]) { s.id = em[s.id]; changed = true; }
        if (s.dev && dm[s.dev]) { s.dev = dm[s.dev]; changed = true; }
        // ... and a set step's attributes are read as a starting state's are
        if (s.attrs && typeof s.attrs === 'object') {
          const ar = replaceInConfig({ _: s.attrs }, em, dm);
          if (ar.changed) { s.attrs = ar.config._; changed = true; }
        }
        if (s.op === 'press' && typeof s.key === 'string' && s.key) {
          try {
            const po = JSON.parse(s.key);
            if (po && typeof po === 'object' && !Array.isArray(po)) {
              const pr = replaceInConfig({ _: po }, em, dm);
              if (pr.changed) {
                s.key = JSON.stringify(sortDeep(pr.config._));
                changed = true;
              }
            }
          } catch (e) { /* leave malformed press key untouched */ }
        }
        if ((s.op === 'event' || s.op === 'webhook' || s.data) && s.data && typeof s.data === 'object') {
          const dr = replaceInConfig({ _: s.data }, em, dm);
          if (dr.changed) { s.data = dr.config._; changed = true; }
        }
        if (s.vars && typeof s.vars === 'object') {
          const vr = replaceInConfig({ _: s.vars }, em, dm);
          if (vr.changed) { s.vars = vr.config._; changed = true; }
        }
        return s;
      });
    }
    if (Array.isArray(copy.expect)) {
      copy.expect = copy.expect.map((x) => {
        if (!x || typeof x !== 'object') return x;
        if (x.id && em[x.id]) { x.id = em[x.id]; changed = true; }
        if (isRule(x) && em[x.other]) { x.other = em[x.other]; changed = true; }
        return x;
      });
    }
    // (rc21) a recorded answer is its run's: left under the old script's id, the replay no longer found it
    if (Array.isArray(copy.answers)) copy.answers.forEach((x) => { if (x && typeof x === 'object' && typeof x.key === 'string' && em[x.key]) { x.key = em[x.key]; changed = true; } });
    return copy;
  });
  return { checks: next, changed, conflicts };
}

function normTokens(e) {
  const id = String((e && e.entity_id) || '');
  const obj = id.includes('.') ? id.split('.')[1] : id;
  const nm = String((e && (e.original_name || e.name)) || '');
  return new Set((obj + ' ' + nm).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2));
}

// Suggest an entity-to-entity mapping when replacing an old device with a new device.
// Matches by: (1) unique domain + device_class, (2) sole entity of that domain on both devices,
// (3) highest suffix/name token overlap within the same domain.
export function suggestDeviceMapping(oldEnts, newEnts) {
  const olds = (oldEnts || []).map((e) => ({
    entity_id: e.entity_id,
    domain: String(e.entity_id || '').split('.')[0],
    dc: e.device_class || e.original_device_class || '',
    name: e.name || e.original_name || e.entity_id,
    tokens: normTokens(e),
  })).filter((e) => ENT_ID_RE.test(e.entity_id));

  const news = (newEnts || []).map((e) => ({
    entity_id: e.entity_id,
    domain: String(e.entity_id || '').split('.')[0],
    dc: e.device_class || e.original_device_class || '',
    name: e.name || e.original_name || e.entity_id,
    tokens: normTokens(e),
  })).filter((e) => ENT_ID_RE.test(e.entity_id));

  const used = new Set();
  const picked = new Map();

  // Pass 1: exact domain + unique device_class
  olds.forEach((o) => {
    if (!o.dc) return;
    const sameOld = olds.filter((x) => x.domain === o.domain && x.dc === o.dc);
    const sameNew = news.filter((x) => !used.has(x.entity_id) && x.domain === o.domain && x.dc === o.dc);
    if (sameOld.length === 1 && sameNew.length === 1) {
      picked.set(o.entity_id, sameNew[0].entity_id);
      used.add(sameNew[0].entity_id);
    }
  });

  const dcConflict = (a, b) => !!(a.dc && b.dc && a.dc !== b.dc);

  // Pass 2: sole entity in domain on both sides
  olds.forEach((o) => {
    if (picked.has(o.entity_id)) return;
    const sameNew = news.filter((x) => !used.has(x.entity_id) && x.domain === o.domain);
    if (olds.filter((x) => x.domain === o.domain).length === 1 && news.filter((x) => x.domain === o.domain).length === 1 && sameNew.length === 1 && !dcConflict(o, sameNew[0])) {
      picked.set(o.entity_id, sameNew[0].entity_id);
      used.add(sameNew[0].entity_id);
    }
  });

  // Pass 3: same domain + token overlap score (preferring matching device_class if present)
  olds.forEach((o) => {
    if (picked.has(o.entity_id)) return;
    const cands = news.filter((x) => !used.has(x.entity_id) && x.domain === o.domain);
    let best = null, bestScore = 0;
    cands.forEach((n) => {
      if (dcConflict(o, n)) return;
      let score = 0;
      if (o.dc && n.dc && o.dc === n.dc) score += 3;
      o.tokens.forEach((w) => { if (n.tokens.has(w)) score += 1; });
      if (score > bestScore) { bestScore = score; best = n; }
    });
    if (best && bestScore >= 1) {
      picked.set(o.entity_id, best.entity_id);
      used.add(best.entity_id);
    }
  });

  return olds
    .sort((a, b) => a.domain.localeCompare(b.domain) || a.name.localeCompare(b.name))
    .map((o) => ({
      oldId: o.entity_id,
      oldName: o.name,
      domain: o.domain,
      newId: picked.get(o.entity_id) || '',
      auto: picked.has(o.entity_id),
      candidates: news
        .filter((n) => n.domain === o.domain)
        .concat(news.filter((n) => n.domain !== o.domain))
        .map((n) => ({ id: n.entity_id, name: n.name, domain: n.domain })),
    }));
}

// 0.20.1: what configs hold next to a device that's gone from the registry (a dead device removed): each entity
// reference (an entity ID, or the registry ID Home Assistant's editor writes) beside its device_id, with the domain the
// device trigger, condition or action names. The rows to map when the old device's entities can't be listed.
export function ghostDeviceRefs(configs, deviceId) {
  const out = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    if (v.device_id === deviceId && typeof v.entity_id === 'string') {
      const ref = v.entity_id.trim();
      if ((ENT_ID_RE.test(ref) || REGID_RE.test(ref)) && !out.has(ref)) {
        out.set(ref, { ref, domain: typeof v.domain === 'string' ? v.domain : ENT_ID_RE.test(ref) ? ref.split('.')[0] : '', n: 0 });
      }
      if (out.has(ref)) out.get(ref).n += 1;
    }
    Object.values(v).forEach(walk);
  };
  (configs || []).forEach(walk);
  return [...out.values()];
}

// 0.20.1: likely replacements for an entity that's gone (renamed, or replaced by a new one): same domain, ranked by the
// words of its object ID they share (sensor.kitchen_temp → sensor.kitchen_temperature), then by device class
export function suggestReplacements(oldId, ents, max = 4) {
  if (!ENT_ID_RE.test(oldId || '')) return [];
  const [dom, obj] = oldId.split('.');
  const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const ow = new Set(words(obj));
  const scored = (ents || []).filter((e) => e && e.entity_id !== oldId && e.entity_id.startsWith(dom + '.')).map((e) => {
    const nw = words(e.entity_id.split('.')[1]).concat(words(e.name || e.original_name));
    let score = 0;
    ow.forEach((w) => { if (nw.includes(w)) score += 2; else if (nw.some((x) => x.startsWith(w) || w.startsWith(x))) score += 1; });
    return { id: e.entity_id, score };
  }).filter((x) => x.score >= 2);
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, max).map((x) => x.id);
}
