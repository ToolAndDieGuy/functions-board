// Replace Entity / Device (0.20.0): pure, boundary-safe replacement engine for Home Assistant configs,
// Jinja templates, board layouts, and saved sandbox checks, plus smart device entity mapping.

const ENT_ID_RE = /^[a-z_]+\.[a-z0-9_]+$/;
const ROOT_SKIP_KEYS = new Set(['id', 'alias', 'description']);

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cleanEntityMap(entityMap) {
  const out = {};
  Object.entries(entityMap || {}).forEach(([k, v]) => {
    const a = String(k || '').trim(), b = String(v || '').trim();
    if (ENT_ID_RE.test(a) && ENT_ID_RE.test(b) && a !== b) out[a] = b;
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
// Matches exact tokens and `states.<domain>.<object_id>` while never corrupting prefix/suffix matches (e.g. sensor.t vs sensor.t_2).
export function replaceInText(text, entityMap) {
  if (typeof text !== 'string' || !text) return { value: text, count: 0 };
  const map = cleanEntityMap(entityMap);
  const keys = Object.keys(map);
  if (!keys.length) return { value: text, count: 0 };
  keys.sort((a, b) => b.length - a.length);
  const re = new RegExp(`(^|[^a-z0-9_.]|\\bstates\\.)(${keys.map(escRe).join('|')})(?![a-z0-9_])`, 'g');
  let count = 0;
  const value = text.replace(re, (m, pfx, id) => {
    count += 1;
    return pfx + map[id];
  });
  return { value, count };
}

// Deep-clone and rewrite an automation, script, or helper config object, counting entity and device hits and noting top-level sections.
export function replaceInConfig(cfg, entityMap, deviceMap) {
  const em = cleanEntityMap(entityMap), dm = cleanDeviceMap(deviceMap);
  let entityHits = 0, deviceHits = 0;
  const places = new Set();
  const hasEm = Object.keys(em).length > 0, hasDm = Object.keys(dm).length > 0;
  if (!cfg || typeof cfg !== 'object' || (!hasEm && !hasDm)) {
    return { config: cfg, changed: false, entityHits: 0, deviceHits: 0, places: [] };
  }
  const walk = (v, depth, topKey) => {
    if (typeof v === 'string') {
      if (hasDm && dm[v]) {
        deviceHits += 1;
        if (topKey) places.add(topKey);
        return dm[v];
      }
      if (hasEm) {
        const r = replaceInText(v, em);
        if (r.count) {
          entityHits += r.count;
          if (topKey) places.add(topKey);
          return r.value;
        }
      }
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1, topKey));
    if (v && typeof v === 'object') {
      const out = {};
      Object.entries(v).forEach(([k, val]) => {
        if (depth === 0 && ROOT_SKIP_KEYS.has(k)) { out[k] = val; return; }
        const tk = depth === 0 ? k : topKey;
        out[k] = walk(val, depth + 1, tk);
      });
      return out;
    }
    return v;
  };
  const config = walk(cfg, 0, null);
  return { config, changed: entityHits > 0 || deviceHits > 0, entityHits, deviceHits, places: [...places] };
}

// Remap a function's layout (node positions, builder specs, saved test tools, and stale problem dismissals).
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

  if (out.builders && typeof out.builders === 'object') {
    const nextBuilders = {};
    Object.entries(out.builders).forEach(([k, spec]) => {
      const nk = keyMap[k] || k;
      if (nk !== k) changed = true;
      const r = replaceInConfig(spec, em, dm);
      if (r.changed) changed = true;
      nextBuilders[nk] = r.config;
    });
    out.builders = nextBuilders;
  }

  if (Array.isArray(out.tools)) {
    out.tools = out.tools.map((t) => {
      const r = replaceInConfig(t, em, dm);
      if (r.changed) changed = true;
      return r.config;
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

// Remap saved sandbox checks (start states, items, steps, and expectations).
export function replaceInChecks(checks, entityMap, deviceMap) {
  if (!Array.isArray(checks) || !checks.length) return { checks, changed: false };
  const em = cleanEntityMap(entityMap), dm = cleanDeviceMap(deviceMap);
  if (!Object.keys(em).length && !Object.keys(dm).length) return { checks, changed: false };
  let changed = false;
  const next = checks.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const copy = JSON.parse(JSON.stringify(c));
    if (copy.start && typeof copy.start === 'object') {
      const ns = {};
      Object.entries(copy.start).forEach(([k, v]) => {
        const nk = em[k] || k;
        if (nk !== k) changed = true;
        ns[nk] = v;
      });
      copy.start = ns;
    }
    if (Array.isArray(copy.items)) {
      copy.items = copy.items.map((k) => { const nk = em[k] || k; if (nk !== k) changed = true; return nk; });
    }
    if (Array.isArray(copy.steps)) {
      copy.steps = copy.steps.map((s) => {
        if (!s || typeof s !== 'object') return s;
        if (s.id && em[s.id]) { s.id = em[s.id]; changed = true; }
        if (s.dev && dm[s.dev]) { s.dev = dm[s.dev]; changed = true; }
        return s;
      });
    }
    if (Array.isArray(copy.expect)) {
      copy.expect = copy.expect.map((x) => {
        if (!x || typeof x !== 'object') return x;
        if (x.id && em[x.id]) { x.id = em[x.id]; changed = true; }
        return x;
      });
    }
    return copy;
  });
  return { checks: next, changed };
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

  // Pass 2: sole entity in domain on both sides
  olds.forEach((o) => {
    if (picked.has(o.entity_id)) return;
    const sameOld = olds.filter((x) => !picked.has(x.entity_id) && x.domain === o.domain);
    const sameNew = news.filter((x) => !used.has(x.entity_id) && x.domain === o.domain);
    if (sameOld.length === 1 && sameNew.length === 1) {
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
