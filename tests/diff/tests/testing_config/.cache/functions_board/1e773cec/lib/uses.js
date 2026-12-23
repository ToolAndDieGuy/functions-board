import { ENTITY_RE, toList } from './constants.js';

// What uses each entity in the home (0.25.0): one index built from what the board read, so Where used, Home health's
// helpers nothing uses and the impact preview answer the same way. Pure: everything comes in, nothing is asked.
//
// o.logic      [{ id, refs }]: every automation and script with analyze()'s refs
// o.reached    (ref) → the entities a reference reaches past its own name (an area, floor or label target; an action
//              on a device), as the board resolves targets
// o.states     Home Assistant's states (groups and scenes hold their members in attributes.entity_id)
// o.isGroup    (entity id) → true for a group helper set up in the UI (its domain is what it groups)
// o.sources    { helper id: { entities, how } }: what each derived helper reads (template, min/max, threshold …)
// o.nodered    the Node-RED groups last read: { name, tabLabel, trig, read, change, calls }
// o.dashboards [{ id, title, cfg }]: each dashboard's config (Home Assistant's own, made by itself, has none)
// o.known      (text) → the entity id it names, or null
//
// An item's use of itself doesn't count. Each entry: { who, kind (logic | group | helper | nodered | dashboard),
// roles, via (the references it was reached through), how (a helper's kind), name and tab (a flow), title (a dashboard) }.
export const USE_KINDS = ['logic', 'helper', 'group', 'nodered', 'dashboard'];
const NR_ROLES = [['trig', 'trigger'], ['read', 'condition'], ['change', 'action'], ['calls', 'call']];

export function buildUses(o) {
  const idx = new Map();
  const put = (target, who, kind, role, extra) => {
    if (!target || target === who) return;
    let byWho = idx.get(target);
    if (!byWho) idx.set(target, (byWho = new Map()));
    // a group is listed as a group, not again as a helper reading it
    if (kind === 'helper' && byWho.has('group|' + who)) return;
    const k = kind + '|' + who;
    let e = byWho.get(k);
    const { via, ...more } = extra || {};
    if (!e) byWho.set(k, (e = Object.assign({ who, kind }, more, { roles: new Set(), via: new Set() })));
    if (role) e.roles.add(role);
    if (via) e.via.add(via);
  };
  (o.logic || []).forEach(({ id, refs }) => (refs || []).forEach((r) => {
    const roles = r.tpl ? [r.role, 'template'] : [r.role];
    roles.forEach((role) => put(r.ref, id, 'logic', role));
    const past = o.reached ? o.reached(r) || [] : [];
    past.forEach((x) => { if (x !== r.ref) roles.forEach((role) => put(x, id, 'logic', role, { via: r.ref })); });
  }));
  Object.values(o.states || {}).forEach((st) => {
    const id = st.entity_id, dom = id.split('.')[0];
    if (dom !== 'scene' && dom !== 'group' && !(o.isGroup && o.isGroup(id))) return;
    toList(st.attributes && st.attributes.entity_id).forEach((x) => { if (typeof x === 'string') put(x, id, 'group', 'member'); });
  });
  Object.entries(o.sources || {}).forEach(([hid, src]) => ((src && src.entities) || []).forEach((x) => put(x, hid, 'helper', 'reads', { how: (src && src.how) || 'helper' })));
  (o.nodered || []).forEach((g) => NR_ROLES.forEach(([f, role]) => (g[f] || []).forEach((x) => put(x, 'nr:' + (g.id || g.name), 'nodered', role, { name: g.name, tab: g.tabLabel || '' }))));
  (o.dashboards || []).forEach((d) => {
    if (!d || !d.cfg || typeof d.cfg !== 'object') return;
    const txt = JSON.stringify(d.cfg), seen = new Set();
    for (const m of txt.matchAll(ENTITY_RE)) {
      const e = o.known ? o.known(m[0]) : m[0];
      if (e && !seen.has(e)) { seen.add(e); put(e, 'dash:' + (d.id || 'default'), 'dashboard', 'shown', { title: d.title || '' }); }
    }
  });
  const out = (e) => Object.assign({}, e, { roles: [...e.roles], via: [...e.via] });
  const order = (a, b) => USE_KINDS.indexOf(a.kind) - USE_KINDS.indexOf(b.kind);
  return {
    // who uses it, in the order Where used lists them (automations and scripts first); kinds: only these
    of(id, kinds) {
      const m = idx.get(id);
      if (!m) return [];
      const list = [...m.values()].filter((e) => !kinds || kinds.includes(e.kind)).map(out);
      return list.sort(order);
    },
    // who uses any of them, each once (roles and via merged): a device with its entities, say
    ofAny(ids, kinds) {
      const merged = new Map();
      ids.forEach((id) => this.of(id, kinds).forEach((e) => {
        if (ids.includes(e.who)) return;
        // reached through one of them (a device's action reaching its entities) is a use of it, not through it
        const via = e.via.filter((v) => !ids.includes(v)), k = e.kind + '|' + e.who, was = merged.get(k);
        if (!was) { merged.set(k, Object.assign({}, e, { roles: e.roles.slice(), via })); return; }
        e.roles.forEach((r) => { if (!was.roles.includes(r)) was.roles.push(r); });
        via.forEach((v) => { if (!was.via.includes(v)) was.via.push(v); });
      }));
      return [...merged.values()].sort(order);
    },
    used(id, kinds) { return this.of(id, kinds).length > 0; },
  };
}
