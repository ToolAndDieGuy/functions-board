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

// a label's name as one it's alike to would write it: case, spaces and punctuation aside, and a plural's s
export function labelKey(name) {
  const k = String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
  return k.length > 3 ? k.replace(/(?:es|s)$/, '') : k;
}
// labels alike by name: [[label_id, …], …], each group of two or more, in the order the labels came
export function labelsAlike(usage) {
  const groups = new Map();
  (usage || []).forEach((u) => { const k = labelKey(u.name); if (!k) return; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u.label_id); });
  return [...groups.values()].filter((g) => g.length > 1);
}

// the writes that move everything holding from onto into (Home Assistant deletes from afterwards), each holder's
// labels as they'll be: [{ reg: entity | device | area, data }]; ents, devs, areas as labelUsage takes them
export function mergeWrites(from, into, ents, devs, areas) {
  const out = [];
  const moved = (labels) => { const l = (labels || []).filter((x) => x !== from); if (!l.includes(into)) l.push(into); return l; };
  (ents || []).forEach((e) => { if ((e.labels || []).includes(from)) out.push({ reg: 'entity', data: { entity_id: e.entity_id, labels: moved(e.labels) } }); });
  (devs || []).forEach((d) => { if ((d.labels || []).includes(from)) out.push({ reg: 'device', data: { device_id: d.id, labels: moved(d.labels) } }); });
  (areas || []).forEach((a) => { if ((a.labels || []).includes(from)) out.push({ reg: 'area', data: { area_id: a.area_id, labels: moved(a.labels) } }); });
  return out;
}

// what a label's holders take or give up: the write for one holder (an entity id, 'device:<id>' or 'area:<id>'),
// with the label added or taken off, or null when it already is so
export function labelWrite(id, lid, add, ents, devs, areas) {
  const set = (labels) => { const has = (labels || []).includes(lid); if (has === add) return null; return add ? [...(labels || []), lid] : (labels || []).filter((x) => x !== lid); };
  if (id.startsWith('device:')) { const d = (devs || []).find((x) => x.id === id.slice(7)); const l = d && set(d.labels); return l ? { reg: 'device', data: { device_id: d.id, labels: l } } : null; }
  if (id.startsWith('area:')) { const a = (areas || []).find((x) => x.area_id === id.slice(5)); const l = a && set(a.labels); return l ? { reg: 'area', data: { area_id: a.area_id, labels: l } } : null; }
  const e = (ents || []).find((x) => x.entity_id === id);
  const l = e && set(e.labels);
  return l ? { reg: 'entity', data: { entity_id: e.entity_id, labels: l } } : null;
}
