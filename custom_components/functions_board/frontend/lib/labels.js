// The label manager (0.36.0): every label with what holds it, across every kind Home Assistant labels (entities by
// kind, devices, areas); labels nothing holds; labels alike by name; and the writes a merge makes. Pure: the
// registries come in. Home Assistant's own Labels page keeps a label's name, icon and color; this is what it can't
// show in one place.
import { HELPER_DOMAINS, HELPER_PLATFORMS } from './constants.js';

export const LABEL_KINDS = ['automation', 'script', 'scene', 'helper', 'entity', 'device', 'area'];

// the kind an entity registry entry is, for the manager's counts
export function labelKind(e) {
  const dom = String(e.entity_id || '').split('.')[0];
  if (dom === 'automation' || dom === 'script' || dom === 'scene') return dom;
  if (HELPER_DOMAINS.has(dom) || HELPER_PLATFORMS.has(e.platform)) return 'helper';
  return 'entity';
}

// labels: the label registry; ents, devs, areas: the registries; isFn(label_id) → it's a function's label
// → [{ label_id, name, icon, color, fn, by: { kind: [ids] }, n }] in the label registry's order. A device is
// 'device:<id>', an area 'area:<id>', an entity its entity id.
export function labelUsage(labels, ents, devs, areas, isFn = () => false) {
  const out = new Map((labels || []).map((l) => [l.label_id, {
    label_id: l.label_id, name: l.name || l.label_id, icon: l.icon || null, color: l.color || null, fn: !!isFn(l.label_id),
    by: Object.fromEntries(LABEL_KINDS.map((k) => [k, []])), n: 0,
  }]));
  const add = (lid, kind, id) => { const u = out.get(lid); if (u) { u.by[kind].push(id); u.n++; } };
  (ents || []).forEach((e) => (e.labels || []).forEach((lid) => add(lid, labelKind(e), e.entity_id)));
  (devs || []).forEach((d) => (d.labels || []).forEach((lid) => add(lid, 'device', 'device:' + d.id)));
  (areas || []).forEach((a) => (a.labels || []).forEach((lid) => add(lid, 'area', 'area:' + a.area_id)));
  return [...out.values()];
}

// (0.36.1) a label's name as one it's alike to would write it: case, spaces and punctuation aside, any script's
// letters and numbers kept (a name in Chinese or with accents is compared too, not emptied)
export function labelKey(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
// a guess at an English plural's singular, for "maybe the same": batteries → battery, boxes → box, garages → garage;
// a word ending in ss, us or is keeps its s (status, glass, axis). Only latin letters; anything else as it is
export function labelStem(key) {
  const k = String(key || '');
  if (!/^[a-z0-9]+$/.test(k) || k.length < 4) return k;
  if (/[^aeiou]ies$/.test(k) && k.length > 4) return k.slice(0, -3) + 'y';
  if (/(ch|sh|x|z|ss)es$/.test(k)) return k.slice(0, -2);
  if (/s$/.test(k) && !/(ss|us|is)$/.test(k)) return k.slice(0, -1);
  return k;
}
// labels alike by name: [{ ids: [label_id, …], how: 'same' | 'plural' }], each group of two or more, in the order the
// labels came. 'same' is the same name but for case, spaces and punctuation; 'plural' only a guess at a plural
export function labelsAlike(usage) {
  const by = (f) => { const g = new Map(); (usage || []).forEach((u) => { const k = f(u); if (!k) return; if (!g.has(k)) g.set(k, []); g.get(k).push(u.label_id); }); return [...g.values()].filter((x) => x.length > 1); };
  const same = by((u) => labelKey(u.name)), inSame = new Set(same.flat());
  const plural = by((u) => labelStem(labelKey(u.name))).filter((ids) => !ids.every((id) => inSame.has(id)) && new Set(ids.map((id) => labelKey((usage.find((u) => u.label_id === id) || {}).name))).size > 1);
  return same.map((ids) => ({ ids, how: 'same' })).concat(plural.map((ids) => ({ ids, how: 'plural' })));
}

// (0.36.1, B01) what refers to a label itself, apart from what has it: an automation's or script's target or
// condition naming it (analyze()'s 'label:<id>' refs), a template naming it (label_entities('…') and the rest take its
// id or its name, so a quoted id or name in a template counts), a dashboard naming it (a label_id anywhere, or a
// template). logic: [{ id, cfg, refs }]; dashboards: [{ id, title, cfg }] → [{ who, how: target | template | dashboard }]
export function labelRefs(lid, name, logic, dashboards) {
  const out = [], seen = new Set();
  const add = (who, how) => { const k = who + '|' + how; if (!seen.has(k)) { seen.add(k); out.push({ who, how }); } };
  const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const quoted = new RegExp(`(['"])(?:${esc(lid)}${name ? '|' + esc(name) : ''})\\1`);
  const isTpl = (v) => typeof v === 'string' && /\{[{%]/.test(v);
  const walk = (v, f) => { if (Array.isArray(v)) v.forEach((x) => walk(x, f)); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { f(k, x); walk(x, f); }); };
  (logic || []).forEach((x) => {
    if ((x.refs || []).some((r) => r.ref === 'label:' + lid)) add(x.id, 'target');
    if (x.cfg) walk(x.cfg, (k, v) => { if (isTpl(v) && quoted.test(v)) add(x.id, 'template'); });
  });
  (dashboards || []).forEach((d) => {
    if (!d || !d.cfg) return;
    walk(d.cfg, (k, v) => {
      if (k === 'label_id' && (v === lid || (Array.isArray(v) && v.includes(lid)))) add('dash:' + d.id, 'dashboard');
      if (isTpl(v) && quoted.test(v)) add('dash:' + d.id, 'dashboard');
    });
  });
  return out;
}

// a holder as the manager writes it (an entity id, 'device:<id>' or 'area:<id>') → { reg, id }
export function holderOf(id) {
  if (id.startsWith('device:')) return { reg: 'device', id: id.slice(7) };
  if (id.startsWith('area:')) return { reg: 'area', id: id.slice(5) };
  return { reg: 'entity', id };
}

// (0.36.10, S4) the board's data for labels Home Assistant no longer has. Before, a function's layout and saved checks
// were deleted as soon as a read of the registries lacked its label: a label deleted by mistake and made again (with
// the same id, from its name) came back with nothing, and Home Assistant starting with an empty label registry (its
// file unreadable) would have deleted every function's. Now:
//   - a function whose label is gone leaves the list, and its layout is marked (gone: when, goneFn: it was on the list);
//   - its label back within GONE_KEEP_MS: the mark goes, and a function that was on the list is on it again;
//   - gone longer: its label is in `dropped`, for its layout, saved checks and versions to go ((0.39.0b9) as one change the board
//     asks for: until that is done they are here as they were, never the one without the other);
//   - no labels at all, or every function's label gone at once (two or more): nothing changes (`held`): that's
//     a registry that couldn't be read, not labels deleted.
// data: { functions, layouts, checks } (changed in place); has(label_id); n: how many labels Home Assistant has now
export const GONE_KEEP_MS = 30 * 24 * 3600 * 1000;
export function labelsGone(data, has, n, now, keep = GONE_KEEP_MS) {
  const fns = Array.isArray(data.functions) ? data.functions : [];
  const layouts = data.layouts || (data.layouts = {}), checks = data.checks || {};
  const out = { changed: false, dropped: [], held: false };
  const keys = new Set([...fns, ...Object.keys(layouts), ...Object.keys(checks).filter((k) => (checks[k] || []).length)]);
  const gone = [...keys].filter((k) => !has(k));
  if (gone.length && (!n || (fns.length >= 2 && fns.every((l) => !has(l))))) { out.held = true; return out; }
  const left = new Set(fns.filter((l) => !has(l)));
  gone.forEach((k) => {
    const L = layouts[k] || (layouts[k] = { nodes: {}, frames: [], notes: [] });
    if (!Number.isFinite(L.gone)) { L.gone = now; out.changed = true; }
    if (left.has(k) && !L.goneFn) { L.goneFn = true; out.changed = true; }
    if (now - L.gone > keep) out.dropped.push(k);
  });
  const back = [];
  Object.keys(layouts).forEach((k) => {
    const L = layouts[k];
    if (!L || !has(k) || (L.gone === undefined && L.goneFn === undefined)) return;
    if (L.goneFn && !fns.includes(k)) back.push(k);
    delete L.gone; delete L.goneFn; out.changed = true;
  });
  if (left.size || back.length) { data.functions = fns.filter((l) => !left.has(l)).concat(back); out.changed = true; }
  return out;
}
