// How a home's functions depend on each other (0.39.0). One function depends on another when something the other does is something
// it goes by: an automation of the one changes an entity (or a group of them, an area) that an automation of the other starts
// from or asks about, fires an event it listens for, or runs or turns off an automation or script of it. Worked out from what the
// automations and scripts say (analyze()'s refs), never from guesses about names. Pure: everything comes in.
//
// o: { logic: [{ id, refs }], fnsOf(id) → labels, reached(ref) → entities a target reaches, sources: { helper: { entities } }
//      (what each template sensor, group helper, threshold … reads), states (groups hold their members), functions: [labels] }
import { TPL_RE, toList } from './constants.js';

const EID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const isLogic = (id) => /^(automation|script)\./.test(id);

function wires(o) {
  const next = new Map(), put = (a, b) => { if (a !== b) { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); } };
  // what follows an entity by itself: a helper worked out from it, a group it is in
  Object.entries(o.sources || {}).forEach(([hid, src]) => ((src && src.entities) || []).forEach((x) => put(x, hid)));
  const members = new Map();
  Object.entries(o.states || {}).forEach(([id, st]) => {
    const list = toList(st && st.attributes && st.attributes.entity_id).filter((x) => typeof x === 'string' && EID.test(x));
    if (!list.length || id.startsWith('scene.')) { if (list.length) members.set(id, list); return; }
    members.set(id, list); list.forEach((x) => put(x, id));
  });
  // each automation's and script's writes and reads: entity (or event:x) → how
  const does = new Map(), goes = new Map();
  (o.logic || []).forEach(({ id, refs }) => {
    const w = new Map(), r = new Map();
    (refs || []).forEach((x) => {
      if (x.off || /^(svc|nact|device|area|floor|label):/.test(x.ref) && !(o.reached && (o.reached(x) || []).length)) return;
      const ents = [x.ref].concat(o.reached ? o.reached(x) || [] : []).filter((e) => EID.test(e) || e.startsWith('event:'));
      const out = x.role === 'action' || x.role === 'call';
      ents.forEach((e) => {
        if (e === id) return;
        if (out) { [e, ...(members.get(e) || [])].forEach((y) => { if (!w.has(y)) w.set(y, { via: y === e ? null : e, svc: x.svc || null }); }); }
        else if (r.get(e) !== 'starts') r.set(e, x.role === 'trigger' ? 'starts' : 'asks');
      });
    });
    does.set(id, w); goes.set(id, r);
  });
  // what changes with an entity, itself first: [{ ent, via: [what it goes through] }], the shortest way to each. (0.39.0b12) All of it,
  // however many helpers and groups lie between (each is gone through once): it ended at the third, and what lay behind it was neither
  // in the Map nor among what an edit reaches, with no word of that
  const held = new Map();
  const after = (e) => {
    if (held.has(e)) return held.get(e);
    const out = [{ ent: e, via: [] }], seen = new Set([e]);
    for (let i = 0; i < out.length; i++) (next.get(out[i].ent) || []).forEach((x) => { if (!seen.has(x)) { seen.add(x); out.push({ ent: x, via: out[i].via.concat(out[i].ent) }); } });
    held.set(e, out);
    return out;
  };
  return { does, goes, after, members: (e) => members.get(e) || ((o.sources || {})[e] || {}).entities || [] };
}

// → { nodes: [{ label, n: how many automations and scripts, out, into, lone }], links: [{ id, from, to, starts: whether it sets it
//     going (else it is only asked about), why: [{ ent, as: what the other reads when it isn't ent itself, via, set: [ids],
//     read: [{ id, how: starts | asks | runs }] }] }], both: [{ a, b, ents: [{ ent, a: [ids], b: [ids] }] }] } (both: two that
//     command one entity, neither going by it), settings: [{ ent, read: [{ label, starts }] }] (a helper a person sets
//     that automations of two or more functions go by and nothing in the home's automations and scripts sets) }
const SETTING = /^(input_number|input_datetime|input_boolean|input_select|input_text)\./;
export function functionMap(o) {
  const W = wires(o), fns = new Set(o.functions || []), of = (id) => (o.fnsOf(id) || []).filter((l) => fns.has(l));
  const readers = new Map();
  W.goes.forEach((r, id) => { if (of(id).length) r.forEach((how, e) => { if (!readers.has(e)) readers.set(e, []); readers.get(e).push({ id, how }); }); });
  const links = new Map(), setters = new Map();
  W.does.forEach((w, id) => {
    const from = of(id);
    if (!from.length) return;
    w.forEach((x, ent) => {
      const hits = W.after(ent).flatMap((y) => (readers.get(y.ent) || []).map((z) => ({ ent, as: y.ent, via: x.via, id: z.id, how: z.how }))).concat(isLogic(ent) ? [{ ent, as: ent, via: x.via, id: ent, how: 'runs' }] : []);
      hits.forEach((h) => {
        if (h.id === id) return;
        of(h.id).forEach((to) => from.forEach((f) => {
          // (one in both functions is no dependence of the one on the other)
          if (f === to || from.includes(to) || of(h.id).includes(f)) return;
          const k = f + '>' + to, why = `${h.ent}|${h.as}`;
          if (!links.has(k)) links.set(k, { id: k, from: f, to, why: new Map() });
          const l = links.get(k);
          if (!l.why.has(why)) l.why.set(why, { ent: h.ent, as: h.as === h.ent ? null : h.as, via: h.via, set: new Set(), read: new Map() });
          const y = l.why.get(why);
          y.set.add(id);
          if (y.read.get(h.id) !== 'starts') y.read.set(h.id, h.how);
        }));
      });
      if (!isLogic(ent) && !ent.startsWith('event:')) from.forEach((f) => { if (!setters.has(ent)) setters.set(ent, new Map()); const m = setters.get(ent); if (!m.has(f)) m.set(f, new Set()); m.get(f).add(id); });
    });
  });
  const rank = { starts: 0, runs: 1, asks: 2 };
  const out = [...links.values()].map((l) => {
    const why = [...l.why.values()].map((y) => ({ ent: y.ent, as: y.as, via: y.via, set: [...y.set].sort(), read: [...y.read].map(([id, how]) => ({ id, how })).sort((a, b) => rank[a.how] - rank[b.how] || (a.id < b.id ? -1 : 1)) }))
      .sort((a, b) => rank[a.read[0].how] - rank[b.read[0].how] || (a.ent < b.ent ? -1 : 1));
    return { id: l.id, from: l.from, to: l.to, starts: why.some((y) => y.read.some((r) => r.how !== 'asks')), why };
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
  const both = new Map();
  setters.forEach((m, ent) => {
    const ls = [...m.keys()].sort();
    ls.forEach((a, i) => ls.slice(i + 1).forEach((b) => {
      const A = [...m.get(a)], B = [...m.get(b)];
      if (A.some((x) => B.includes(x)) || links.has(a + '>' + b) && links.get(a + '>' + b).why.has(`${ent}|${ent}`) || links.has(b + '>' + a) && links.get(b + '>' + a).why.has(`${ent}|${ent}`)) return;
      const k = a + '|' + b;
      if (!both.has(k)) both.set(k, { a, b, ents: [] });
      both.get(k).ents.push({ ent, a: A.sort(), b: B.sort() });
    }));
  });
  const count = new Map();
  (o.logic || []).forEach((x) => of(x.id).forEach((l) => count.set(l, (count.get(l) || 0) + 1)));
  const nodes = (o.functions || []).map((label) => { const a = out.filter((l) => l.from === label).length, b = out.filter((l) => l.to === label).length; return { label, n: count.get(label) || 0, out: a, into: b, lone: !a && !b }; });
  const written = new Set();
  W.does.forEach((w) => w.forEach((x, ent) => written.add(ent)));
  const settings = [...readers].filter(([e]) => SETTING.test(e) && !written.has(e)).map(([ent, rs]) => {
    const by = new Map();
    rs.forEach((r) => of(r.id).forEach((l) => by.set(l, by.get(l) || r.how === 'starts')));
    return { ent, read: [...by].map(([label, starts]) => ({ label, starts })).sort((a, b) => (a.label < b.label ? -1 : 1)) };
  }).filter((s) => s.read.length > 1).sort((a, b) => (a.ent < b.ent ? -1 : 1));
  return { nodes, settings, links: out, both: [...both.values()].map((x) => Object.assign(x, { ents: x.ents.sort((p, q) => (p.ent < q.ent ? -1 : 1)) })).sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1)) };
}

// ---- following it (0.39.0b11: one walk, for the Map's "what feels it" and for what an edit reaches; Compare had one of its own, which
// stopped at a script the edited automation calls). Two edges, one after the other: what an entity does by changing (whoever goes
// by it, itself or by way of a helper or group made of it) and what a piece does by running (what it sets, and what it runs: a
// script called runs too, which is another thing than its state changing, that whoever goes by it feels).
// starts: [{ ent }] an entity that changes, or [{ piece }] an automation or script that may do otherwise than before
// → { at: Map(function → { label, steps: how many pieces away, path: [each thing on the way], from: the start }), its nearest way, of two
// as near the one with less on it; cut:
// it was followed for STEPS pieces and there was more }
const STEPS = 12;
// a way as it is shown: its middle folded where it is long. → [thing, …], a number for how many are left out there
export const wayShort = (path, ends = 3) => (path.length <= ends * 2 + 1 ? path.slice() : [...path.slice(0, ends), path.length - ends * 2, ...path.slice(-ends)]);
function follow(starts, W, of) {
  const readers = new Map(), at = new Map(), seen = new Set(), queue = [];
  W.goes.forEach((r, id) => r.forEach((how, e) => { if (!readers.has(e)) readers.set(e, []); readers.get(e).push(id); }));
  const push = (id, n, path, from) => { if (seen.has(id)) return; seen.add(id); queue.push({ id, n, path: path[path.length - 1] === id ? path : path.concat(id), from }); };
  // (told: a piece set or ran it: one that is a piece itself runs)
  const changed = (e, path, n, from, told) => W.after(e).forEach((y) => (readers.get(y.ent) || []).concat(isLogic(y.ent) && told ? [y.ent] : []).forEach((id) => push(id, n + 1, path.concat(y.via.filter((v) => v !== e), y.ent === e ? [] : [y.ent]), from)));
  let cut = false;
  // (the pieces an edit is of come first: what they reach is reached from them, not by way of one another)
  starts.filter((s) => s.piece).forEach((s) => push(s.piece, 0, [s.piece], s.piece));
  starts.forEach((s) => { const e = s.ent || s.piece; changed(e, [e], 0, e, false); });
  while (queue.length) {
    // (they come nearest first: the first way to a function is its nearest)
    const q = queue.shift(), does = [...(W.does.get(q.id) || new Map()).keys()];
    of(q.id).forEach((l) => { const had = at.get(l); if (!had || (had.steps === q.n && had.path.length > q.path.length)) at.set(l, { label: l, steps: q.n, path: q.path, from: q.from }); });
    if (q.n < STEPS) does.forEach((e) => changed(e, q.path.concat(e), q.n, q.from, true));
    else if (does.some((e) => W.after(e).some((y) => (readers.get(y.ent) || []).concat(isLogic(y.ent) ? [y.ent] : []).some((id) => !seen.has(id))))) cut = true;
  }
  return { at, cut };
}

// what feels it when an entity changes, fails or goes: the automations that go by it, what those change, those that go by that,
// and so on → [{ label, steps: how many automations away, path: [entity, automation, entity, …, the automation in this function] }],
// nearest first; cut: there is more than was followed; and direct: [{ id, how: starts | asks | sets, labels }] everything that names it
export function feltBy(ent, o) {
  const W = wires(o), fns = new Set(o.functions || []), of = (id) => (o.fnsOf(id) || []).filter((l) => fns.has(l)), direct = [];
  W.goes.forEach((r, id) => { if (r.has(ent)) direct.push({ id, how: r.get(ent), labels: of(id) }); });
  W.does.forEach((w, id) => { if (w.has(ent) && !direct.some((d) => d.id === id)) direct.push({ id, how: 'sets', labels: of(id) }); });
  const { at, cut } = follow([{ ent }], W, of);
  return { all: [...at.values()].map(({ label, steps, path }) => ({ label, steps, path })), cut, direct: direct.sort((a, b) => (a.id < b.id ? -1 : 1)) };
}
// (0.39.0b4) what a change reaches: the other functions that could behave differently when these are changed (ids: helpers whose
// settings change, automations and scripts whose configs do; but: the function being edited) → { list: [{ label, steps, path, from }],
// nearest first, cut: there is more than was followed }. A helper: whoever goes by it. An automation or script: the functions it is
// also part of (steps 0), whoever starts from it, and whoever goes by what it changes or runs. Give o.logic the changed ones with
// what they name as edited too: what an edit starts to change is reached as well
export function reachOf(ids, o, but) {
  const fns = new Set(o.functions || []), of = (id) => (o.fnsOf(id) || []).filter((l) => fns.has(l));
  const { at, cut } = follow((ids || []).map((id) => (isLogic(id) ? { piece: id } : { ent: id })), wires(o), of);
  return { list: [...at.values()].filter((x) => x.label !== but).sort((a, b) => a.steps - b.steps || (a.label < b.label ? -1 : 1)), cut };
}
// (0.39.3) what these could have made otherwise in one scenario (what isn't known of it: lib/sandbox/known.js), or null: anything. "Anything" is the answer
// wherever a config doesn't say by name what it goes by or sets, and never "nothing": a name worked out by a template, a scene, a message, a target nobody
// could look up. One unknown in a day used to cost every rule of the function its answer, those that had nothing to do with it too.
// ids: entities, or automations and scripts that may have run otherwise. told: those of them that whoever acts on them may have gone by. What a template names is
// taken as it is written, whatever its domain: the board's list of domains (ENTITY_RE) is of those it draws, and an integration's own isn't on it. o: { told, logic: [{ id, refs, cfg }], reached(ref), sources: { helper: { entities, all } },
// states } → Set of entities, automations and scripts, and events as "event:x"; null
const READS = /\b(states|state_attr|is_state|is_state_attr|has_value|state_translated|expand|closest|distance)\s*\(\s*(?!['"][a-z0-9_]+\.[a-z0-9_]+['"]\s*[,)])|\bstates\s*(\[|\.\s*[a-z0-9_]+\b(?!\s*\.\s*[a-z0-9_]))|\|\s*expand\b|['"][a-z0-9_]+\.['"]|\.format\s*\(|\b(area|device|floor|label|integration|config_entry)_(entities|devices|areas)\b|\{%-?\s*(import|from|include)\b/;
const AIMS = new Set(['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id', 'action', 'service', 'service_template', 'event', 'event_type', 'scene', 'topic']);
const ANY = /^event:(state_changed|state_reported|call_service|automation_triggered|script_started|timer\.|counter\.|homeassistant)/;
function vagueness(cfg) {
  const out = { goes: !cfg, does: !cfg, names: new Set() };
  const walk = (v, k) => {
    if (typeof v === 'string') { if (TPL_RE.test(v)) { (v.match(/[a-z0-9_]+\.[a-z0-9_]+/g) || []).forEach((x) => out.names.add(x)); if (READS.test(v)) out.goes = true; if (AIMS.has(k)) out.does = true; } return; }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, k)); return; }
    if (!v || typeof v !== 'object') return;
    if (v.use_blueprint) out.goes = out.does = true;
    if (v.scene || [v.action, v.service].some((x) => typeof x === 'string' && /^(scene|mqtt|group|zwave_js|zha|homeassistant)\.(?!turn_o|toggle|update_entity)/.test(x))) out.does = true;
    Object.entries(v).forEach(([n, x]) => walk(x, n));
  };
  walk(cfg, null);
  return out;
}
export function touchedBy(ids, o) {
  const W = wires(o), refsOf = new Map((o.logic || []).map((x) => [x.id, x.refs])), out = new Set(), queue = [], put = (e) => { if (!out.has(e)) { out.add(e); queue.push(e); } };
  const loose = new Map((o.logic || []).map(({ id, refs, cfg }) => {
    const v = vagueness(cfg);
    (refs || []).forEach((r) => {
      if (r.off) return;
      const does = r.role === 'action' || r.role === 'call';
      if (does ? /^(mqtt:|scene\.)/.test(r.ref) : ANY.test(r.ref) || r.ref.startsWith('mqtt:')) v[does ? 'does' : 'goes'] = true;
      if (/^(device|area|floor|label):/.test(r.ref) && !(o.reached(r) || []).length) v[does ? 'does' : 'goes'] = true;
    });
    return [id, v];
  }));
  const all = Object.entries(o.sources || {}).filter(([, s]) => s && s.all).map(([h]) => h);
  ids.forEach(put);
  // (what an action of one of them goes by itself: a value it takes, whether it can be told that. It may have stopped the run there)
  W.does.forEach((w, id) => { if ((o.told || []).some((e) => w.has(e))) put(id); });
  if (queue.length) { all.forEach(put); loose.forEach((v, id) => { if (v.goes) put(id); }); }
  while (queue.length) {
    const e = queue.shift();
    // (a person is in a zone, and who is in one is its state)
    if (/^(person|device_tracker)\./.test(e)) Object.keys(o.states || {}).filter((k) => /^(zone|person)\./.test(k)).forEach(put);
    W.after(e).forEach((y) => put(y.ent));
    // (a group told to be another is its members told; a helper that is worked out from others tells them nothing)
    if (!/^(sensor|binary_sensor|zone|person)\./.test(e)) W.members(e).forEach(put);
    W.goes.forEach((r, id) => { if (r.has(e) || (loose.get(id) && loose.get(id).names.has(e))) put(id); });
    if (!isLogic(e)) continue;
    // (whoever runs a script waits for it, and may go by what it gives back)
    if (e.startsWith('script.')) W.does.forEach((w, id) => { if (w.has(e)) put(id); });
    if ((loose.get(e) || { does: true }).does) return null;
    W.does.get(e).forEach((how, x) => put(x));
    // (what it sends or asks for that is nothing's state: a message, by the action that sends it)
    (refsOf.get(e) || []).filter((r) => r.ref.startsWith('svc:') && !r.off).forEach((r) => put(r.ref.slice(4)));
  }
  return out;
}
// every entity that makes a connection, for the picker
export const mapEnts = (m) => [...new Set(m.links.flatMap((l) => l.why.flatMap((y) => [y.ent, ...(y.as ? [y.as] : [])])).concat(m.both.flatMap((b) => b.ents.map((e) => e.ent)), (m.settings || []).map((s) => s.ent)))].filter((e) => EID.test(e)).sort();
// the arrows of the picture, as a function's board has them: one for each way in (what starts something there, what runs or turns it
// on or off, what is only asked about), with how many things make it → [{ id, link, from, to, role, n }]
const ROLE = { starts: 'trigger', runs: 'call', asks: 'condition' };
export const mapArrows = (m) => m.links.flatMap((l) => Object.entries(ROLE).map(([how, role]) => ({ id: l.id + '|' + role, link: l.id, from: l.from, to: l.to, role, n: l.why.filter((y) => y.read.some((r) => r.how === how)).length })).filter((e) => e.n));

// (0.39.0) one function with only what it touches: its arrows, and the functions at their other ends (null: all of it)
export function mapNear(arrows, fns, one) {
  if (!one || !fns.includes(one)) return { arrows, fns };
  const mine = arrows.filter((e) => e.from === one || e.to === one), keep = new Set([one].concat(mine.flatMap((e) => [e.from, e.to])));
  return { arrows: mine, fns: fns.filter((k) => keep.has(k)) };
}

// (0.39.0) something two or more functions set and others go by is drawn once, as a node of its own: an arrow from each that
// sets it, and one to each that goes by it, where that is fewer arrows than one from every setter to every reader.
// A shared setting (functionMap's settings) is a node of its own too: nothing sets it but a person, an arrow goes to each
// function that goes by it, and it is where that one value is changed for all of them.
// → { arrows (mapArrows' with those taken out and the hubs' put in: { hub: entity, link: null }), hubs: [{ ent, set: [fn], read: [fn], setting }] }
export const HUB = 'ent:';
export function mapHubbed(m) {
  const by = new Map();
  m.links.forEach((l) => l.why.forEach((y) => {
    const h = by.get(y.ent) || { ent: y.ent, set: new Set(), read: new Map() };
    h.set.add(l.from);
    h.read.set(l.to, (h.read.get(l.to) || false) || y.read.some((r) => r.how !== 'asks'));
    by.set(y.ent, h);
  }));
  const hubs = [...by.values()].filter((h) => h.set.size >= 2 && h.set.size * h.read.size > h.set.size + h.read.size).sort((a, b) => (a.ent < b.ent ? -1 : 1)), is = new Set(hubs.map((h) => h.ent));
  const arrows = m.links.flatMap((l) => Object.entries(ROLE).map(([how, role]) => ({ id: l.id + '|' + role, link: l.id, from: l.from, to: l.to, role, n: l.why.filter((y) => !is.has(y.ent) && y.read.some((r) => r.how === how)).length })).filter((e) => e.n));
  hubs.forEach((h) => {
    const k = HUB + h.ent;
    [...h.set].sort().forEach((f) => arrows.push({ id: `${f}>${k}|action`, link: null, hub: h.ent, from: f, to: k, role: 'action', n: 1 }));
    [...h.read].sort((a, b) => (a[0] < b[0] ? -1 : 1)).forEach(([t, starts]) => arrows.push({ id: `${k}>${t}|${starts ? 'trigger' : 'condition'}`, link: null, hub: h.ent, from: k, to: t, role: starts ? 'trigger' : 'condition', n: 1 }));
  });
  const out = hubs.map((h) => ({ ent: h.ent, set: [...h.set].sort(), read: [...h.read.keys()].sort(), setting: false }));
  (m.settings || []).filter((s) => !is.has(s.ent)).forEach((s) => {
    const k = HUB + s.ent;
    s.read.forEach((r) => arrows.push({ id: `${k}>${r.label}|${r.starts ? 'trigger' : 'condition'}`, link: null, hub: s.ent, from: k, to: r.label, role: r.starts ? 'trigger' : 'condition', n: 1 }));
    out.push({ ent: s.ent, set: [], read: s.read.map((r) => r.label), setting: true });
  });
  return { arrows, hubs: out };
}
