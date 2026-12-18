// Who a saved thing is now (0.37.1, an audit: N01, N06, N35, N49). One rule for every tool that acts on something it
// kept earlier (a version's items, a snapshot's, the on and off a version remembers): its domain, its platform and
// its unique id say who it is; its entity id only says where it was. An entity id is gone by only when there is no
// identity to go by. Before this, Versions looked at the entity id first, so a saved automation whose entity id had
// been taken by another one since was written over that other one.
//
// saved: { key: the entity id it had, dom, id: its unique id (a config's id, a helper's id), platform, yaml }
//   (platform: the domain's own when not given; yaml: set up in YAML. (0.37.1, a second review: B1) That says only
//   that its config can't be written back: one set up in YAML with an id has a registry entry under that id, and is
//   found by it like any other. Only with no id is there nothing but its entity id to go by)
// ents: the entity registry's entries ({ entity_id, platform, unique_id }); has(entity id): is anything there now
// → { state, id, holder }
//   'same'      it is where it was (id: its entity id)
//   'renamed'   it has another entity id now (id); holder: its old entity id when something else has that now
//   'reused'    it is gone, and its old entity id is another thing's now (holder)
//   'missing'   it is gone, and nothing has its entity id
//   'ambiguous' more than one entity answers to its identity (ids): nothing is done to either
//   'byname'    it has no identity to go by, and something has its entity id (id): the best that can be known
export const platformOf = (dom) => (dom === 'scene' ? 'homeassistant' : dom);
export const domainOf = (entityId) => String(entityId || '').split('.', 1)[0];

export function identify(saved, ents, has) {
  const key = saved.key, dom = saved.dom || domainOf(key);
  const uid = saved.id == null || saved.id === '' ? null : String(saved.id);
  const there = !!(has && has(key));
  if (uid == null) return there ? { state: 'byname', id: key, holder: null } : { state: 'missing', id: null, holder: null };
  const mine = sameIdentity(ents, dom, saved.platform || platformOf(dom), uid);
  if (mine.length > 1) return { state: 'ambiguous', id: null, holder: null, ids: mine.map((e) => e.entity_id) };
  if (mine.length === 1) return mine[0].entity_id === key ? { state: 'same', id: key, holder: null } : { state: 'renamed', id: mine[0].entity_id, holder: there ? key : null };
  return there ? { state: 'reused', id: null, holder: key } : { state: 'missing', id: null, holder: null };
}
// the registry entries with one identity: the same domain, platform and unique id (two integrations, or a sensor and
// a binary sensor of one integration, may share a unique id)
export function sameIdentity(ents, dom, platform, uid) {
  return (ents || []).filter((e) => e && domainOf(e.entity_id) === dom && e.platform === platform && e.unique_id != null && String(e.unique_id) === String(uid));
}
// is this registry entry the thing with that identity (for the gateway's find, after something was made)
export const isIdentity = (e, dom, platform, uid) => sameIdentity([e], dom, platform, uid).length === 1;
// the entity id it has now, when it is there and known to be the same thing (or there is only its name to go by)
export function liveId(saved, ents, has) {
  const r = identify(saved, ents, has);
  return r.state === 'same' || r.state === 'renamed' || r.state === 'byname' ? r.id : null;
}

// Does a config name this entity id? As a whole id, wherever it is written: a target, a trigger, inside a template.
// (`light.kitchen` is not named by `light.kitchen_2` or `xlight.kitchen`; `states.light.kitchen.state` names it.)
// (0.37.1, a second review: B3) also in a template's subscript form, states.input_boolean['permission'] (either
// quote), as Replace reads it: a key or any string of the config
export function namesId(cfg, entityId) {
  if (cfg == null || !entityId) return false;
  const id = String(entityId), dot = id.indexOf('.');
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const whole = new RegExp(`(^|[^A-Za-z0-9_.]|\\bstates\\.)${esc(id)}($|[^A-Za-z0-9_])`);
  const sub = dot > 0 ? new RegExp(`(^|[^A-Za-z0-9_.])states\\.${esc(id.slice(0, dot))}\\[\\s*(['"])${esc(id.slice(dot + 1))}\\2\\s*\\]`) : null;
  const hit = (x) => whole.test(x) || (!!sub && sub.test(x));
  const walk = (v) => (typeof v === 'string' ? hit(v) : Array.isArray(v) ? v.some(walk) : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => hit(k) || walk(x)));
  return walk(cfg);
}
