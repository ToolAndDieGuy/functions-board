// What a change reaches (0.27.0): from the uses engine (lib/uses.js), who uses the items about to be deleted or
// changed, outside those going with them, grouped by the function each user is in. Pure: everything comes in.

// a piece that something of these kinds uses stays when its function is deleted with its items (as since 0.11.0):
// an automation or script, a helper that reads it, a group or scene holding it, a Node-RED flow
export const KEEP_KINDS = new Set(['logic', 'helper', 'group', 'nodered']);
// one only a dashboard shows is offered unticked, saying which (0.27.0): it can be ticked and deleted anyway
export const ASK_KINDS = new Set(['dashboard']);

// ids: what's deleted or changed (a device with its entities, a helper with the entities set up with it); uses: the
// engine's index; o.skip: what goes with them (their uses of each other don't count); o.fnsOf(who) → the functions a
// user is in. → { users: [{ who, kind, roles, via, how, name, tab, title, fns }], byFn: [[label | '', users]],
// counts: { kind: n }, total, keep: users of KEEP_KINDS, ask: users of ASK_KINDS }
export function impactOf(ids, uses, o = {}) {
  const skip = o.skip || new Set(), fnsOf = o.fnsOf || (() => []);
  const users = uses.ofAny(ids).filter((u) => !skip.has(u.who)).map((u) => Object.assign({}, u, { fns: u.kind === 'logic' || u.kind === 'helper' || u.kind === 'group' ? fnsOf(u.who) || [] : [] }));
  const byFn = new Map(), counts = {};
  users.forEach((u) => {
    const k = u.fns[0] || '';
    if (!byFn.has(k)) byFn.set(k, []);
    byFn.get(k).push(u);
    counts[u.kind] = (counts[u.kind] || 0) + 1;
  });
  // functions first, in the order given by fnsOf's answers; what's in none last
  const order = [...byFn.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : 0));
  return {
    users, counts, total: users.length,
    byFn: order.map((k) => [k, byFn.get(k)]),
    keep: users.filter((u) => KEEP_KINDS.has(u.kind)),
    ask: users.filter((u) => ASK_KINDS.has(u.kind)),
  };
}
