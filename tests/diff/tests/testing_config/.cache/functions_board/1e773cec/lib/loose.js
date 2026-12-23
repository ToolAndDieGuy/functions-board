// Not in any function yet (0.37.0): the automations and scripts no function has, the helpers and scenes only one of
// them uses, and the functions each is wired to. Pure: the board hands it every automation's and script's refs (the
// import's roles), who is in which function, and each entity's device.
//
// A function is suggested only for wiring: the item names a piece of the function (it starts from it, changes it,
// runs it or checks it), a piece of the function names the item (runs it, or turns it on and off), or both start from
// one device. Never a name, an area or a date.

// what goes along with the one automation or script that uses it
export const LOOSE_WITH = ['input_boolean', 'input_number', 'input_select', 'input_text', 'input_datetime', 'input_button', 'timer', 'counter', 'schedule', 'scene'];

// the strongest thing an item does with a piece it names: what it starts from says most, what it only checks least
const OUT = [['trigger', 'starts'], ['call', 'runs'], ['action', 'changes'], ['condition', 'checks']];
const RANK = { starts: 0, runs: 1, changes: 2, ran: 3, switched: 4, checks: 5, device: 6 };

// ids: every automation and script. roles: Map(id -> Map(ref -> Set(role))). fnsOf(key): the functions a piece is in.
// devOf(key): the device an entity belongs to (or a device's own id), if any.
// parked(key) (0.38.0): a piece parked for a function. It is in no function on purpose, so it isn't offered one, and
// it doesn't go along with anything.
// Returns [{ id, with: [ids], ties: [{ fn, how, via }], suggest: tie | null }], the wired ones first, as given.
export function looseItems(ids, roles, fnsOf, devOf = () => null, parked = () => false) {
  const inFn = new Map(ids.map((id) => [id, fnsOf(id) || []]));
  const users = new Map();
  ids.forEach((id) => (roles.get(id) || new Map()).forEach((rs, ref) => { if (!users.has(ref)) users.set(ref, new Map()); users.get(ref).set(id, rs); }));
  // the devices each function's own automations start from, and one that does
  const starts = new Map();
  ids.forEach((id) => {
    if (!inFn.get(id).length) return;
    (roles.get(id) || new Map()).forEach((rs, ref) => {
      const d = rs.has('trigger') && devOf(ref);
      if (!d) return;
      if (!starts.has(d)) starts.set(d, new Map());
      inFn.get(id).forEach((fn) => { if (!starts.get(d).has(fn)) starts.get(d).set(fn, id); });
    });
  });
  const out = ids.filter((id) => !inFn.get(id).length && !parked(id)).map((id) => {
    const m = roles.get(id) || new Map(), all = [];
    m.forEach((rs, ref) => {
      const how = (OUT.find(([r]) => rs.has(r)) || [])[1];
      if (how) (fnsOf(ref) || []).forEach((fn) => all.push({ fn, how, via: ref }));
      const d = rs.has('trigger') && devOf(ref);
      if (d && starts.has(d)) starts.get(d).forEach((by, fn) => all.push({ fn, how: 'device', via: d.startsWith('device:') ? d : 'device:' + d, by }));
    });
    (users.get(id) || new Map()).forEach((rs, by) => (inFn.get(by) || []).forEach((fn) => all.push({ fn, how: rs.has('call') ? 'ran' : 'switched', via: by })));
    // one tie a function: its strongest; the functions by how much ties the item to each, then the strongest
    const by = new Map();
    all.forEach((t) => { const g = by.get(t.fn) || { n: 0, best: t }; g.n++; if (RANK[t.how] < RANK[g.best.how]) g.best = t; by.set(t.fn, g); });
    const ties = [...by.values()].sort((a, b) => b.n - a.n || RANK[a.best.how] - RANK[b.best.how] || String(a.best.fn).localeCompare(String(b.best.fn))).map((g) => g.best);
    const w = [...m.keys()].filter((ref) => LOOSE_WITH.includes(ref.split('.')[0]) && ref.indexOf(':') < 0 && !(fnsOf(ref) || []).length && !parked(ref) && users.get(ref).size === 1);
    return { id, with: w, ties, suggest: ties[0] || null };
  });
  return out.filter((x) => x.suggest).concat(out.filter((x) => !x.suggest));
}
