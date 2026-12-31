// The integration's one change of the board's own data (boarddata.py), for the pretend Home Assistants: the same parts, the same
// answers, the same marks. tests/shared/boarddata.json holds the two to each other: every case in it is played on the
// integration's own (tests/backend/test_boarddata.py) and here (tests/boardsync.test.js).
const crypto = require('crypto');

const RULES = 'fn-rules', ASIDE = ['view', 'gone', 'goneFn'], PAUSE = ['paused', 'pausedIds', 'holds', 'holdTokens'];
const CHECK_PARTS = { start: 300, steps: 100, answers: 50, expect: 100, items: 300 }, LAYOUT_PARTS = { pins: 200, 'panel.groups': 50, 'panel.presets': 30, dismissed: 500, tools: 100 };
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x))), isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (v) => (Array.isArray(v) ? '[' + v.map(text).join(',') + ']' : isObj(v) ? '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + text(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v));
const same = (a, b) => text(a) === text(b), size = (v) => Buffer.byteLength(JSON.stringify(v));
const mark = (v) => crypto.createHash('sha1').update(text(v)).digest('hex').slice(0, 16);
const layoutMark = (L) => mark(isObj(L) ? Object.fromEntries(Object.entries(L).filter(([k]) => !ASIDE.includes(k))) : L);
const blank = (L) => !isObj(L) || !Object.entries(L).some(([k, v]) => !ASIDE.includes(k) && !(k === 'dir' && v === 'right') && (Array.isArray(v) ? v.length : isObj(v) ? Object.keys(v).length : v));
const marksOf = (rows) => Object.fromEntries((rows || []).map((r) => [r.id, mark(r)]));

function differ(was, now, at = []) {
  const out = [];
  [...new Set([...Object.keys(was), ...Object.keys(now)])].forEach((k) => {
    if (!at.length && ASIDE.includes(k)) return;
    const a = was[k], b = now[k];
    if (isObj(a) && isObj(b)) out.push(...differ(a, b, at.concat(k)));
    else if (a === undefined || b === undefined || !same(a, b)) out.push(Object.assign({ at: at.concat(k), on: b === undefined ? null : mark(b) }, a === undefined ? {} : { to: a }));
  });
  return out;
}

// st: { functions, layouts, revs, fnRev, checks, checkRevs } (changed in place when it is done)
// → the answer, with told: the notices the integration would send
function change(st, parts, { dry = false, force = false, client = '' } = {}) {
  const fns0 = st.functions || [], lays0 = st.layouts || {}, chk0 = st.checks || {};
  let fns = fns0.slice();
  const lays = Object.assign({}, lays0), chk = {}, wrote = [], changed = [], bad = [], undo = [], placed = new Set(), about = new Set(), bare = [];
  let listed = false;
  const rows = (l) => chk[l] || (chk[l] = (chk0[l] || []).slice()), at = (l, id) => rows(l).findIndex((r) => r.id === id);
  const place = (list, x, i) => list.splice(Number.isInteger(i) && i >= 0 && i <= list.length ? i : list.length, 0, x);
  // (what takes a part back comes with the part itself, for one that finds all as it asks: boarddata.py, back and stood)
  const back = (u, p) => { const { back: was, ...part } = p, loose = p.op === 'layout' && !(p.on === null || typeof p.on === 'string'); undo.push(loose ? u : Object.assign({}, u, { back: part })); };
  const stood = (p) => { if (isObj(p.back)) back(p.back, p); };
  const OPS = {
    check(i, p) {
      const to = p.to == null ? null : p.to;
      if (to && !(typeof to.id === 'string' && to.name && Array.isArray(to.steps) && to.steps.length && Array.isArray(to.expect) && to.expect.length)) { bad.push({ op: i, why: 'a check has a step and something to expect' }); return; }
      if (to && to.id !== p.id) { bad.push({ op: i, why: 'the check has another id' }); return; }
      const list = rows(p.label), k = at(p.label, p.id), now = k >= 0 ? list[k] : null;
      if (same(now, to)) { stood(p); return; }
      if (!force && (p.on == null ? null : p.on) !== (now ? mark(now) : null)) { changed.push({ op: i, label: p.label, id: p.id, now, mark: now ? mark(now) : null }); return; }
      if (!to) list.splice(k, 1); else if (!now) place(list, clone(to), p.at); else list[k] = clone(to);
      if (to) wrote.push([p.label, to]);
      back(Object.assign({ op: 'check', label: p.label, id: p.id, on: to ? mark(to) : null, to: now }, to ? {} : { at: k }), Object.assign({ op: 'check', label: p.label, id: p.id, on: now ? mark(now) : null, to }, 'at' in p ? { at: p.at } : {}));
    },
    move(i, p) {
      const as = p.as || p.id, list = rows(p.label), k = at(p.label, p.id), now = k >= 0 ? list[k] : null;
      if (!now || (!force && p.on !== mark(now))) { if (now || !force) changed.push({ op: i, label: p.label, id: p.id, now, mark: now ? mark(now) : null }); return; }
      const there = rows(p.into), j = at(p.into, as);
      if (j >= 0) { changed.push({ op: i, label: p.into, id: as, now: there[j], mark: mark(there[j]) }); return; }
      const row = Object.assign({}, now, { id: as }, p.name != null ? { name: p.name } : {});
      list.splice(k, 1); place(there, row, p.at);
      undo.push(Object.assign({ op: 'move', label: p.into, id: as, on: mark(row), into: p.label, as: p.id, at: k }, row.name !== now.name ? { name: now.name } : {}));
    },
    layout(i, p) {
      const now = lays[p.label];
      if ('set' in p) {
        const L = isObj(now) ? Object.assign({}, now) : { nodes: {}, frames: [], notes: [] };
        for (const x of Array.isArray(p.set) ? p.set : [null]) {
          if (!x || !Array.isArray(x.at) || !x.at.length || !x.at.every((k) => typeof k === 'string')) { bad.push({ op: i, why: 'no place in the layout named' }); return; }
          let here = L;
          x.at.slice(0, -1).forEach((k) => { here[k] = isObj(here[k]) ? Object.assign({}, here[k]) : {}; here = here[k]; });
          const last = x.at[x.at.length - 1], was = here[last];
          if (!force && (x.on == null ? null : x.on) !== (was === undefined ? null : mark(was))) { changed.push({ op: i, label: p.label, layout: true, at: x.at, now: now || null, rev: (st.revs || {})[p.label] || 0 }); return; }
          if ('to' in x) here[last] = clone(x.to); else delete here[last];
        }
        lays[p.label] = L; placed.add(p.label); about.add(p.label);
        undo.push({ op: 'layout', label: p.label, set: differ(isObj(now) ? now : {}, L) });
        return;
      }
      const to = p.to == null ? null : p.to, rev = (st.revs || {})[p.label] || 0;
      if (to && !isObj(to)) { bad.push({ op: i, why: 'a layout must be an object' }); return; }
      about.add(p.label);
      if (same(now, to)) { stood(p); return; }
      const fits = !('on' in p) || (p.on === null && blank(now)) || (typeof p.on === 'number' && p.on === rev) || (typeof p.on === 'string' && now !== undefined && p.on === layoutMark(now));
      if (!fits && !force) { changed.push({ op: i, label: p.label, layout: true, now: now === undefined ? null : now, rev }); return; }
      if (to) lays[p.label] = Object.fromEntries(Object.entries(clone(to)).filter(([k]) => !PAUSE.includes(k))); else delete lays[p.label];
      const L = lays[p.label];
      if (L && (isObj(now) || p.into)) undo.push({ op: 'layout', label: p.label, set: differ(isObj(now) ? now : {}, L) });
      else back({ op: 'layout', label: p.label, on: L ? layoutMark(L) : null, to: now === undefined ? null : now }, p);
    },
    function(i, p) {
      if (p.to !== 'in' && p.to !== 'out') { bad.push({ op: i, why: 'a function is put in the list or taken out of it' }); return; }
      listed = true;
      const k = fns.indexOf(p.label), b = p.bare ? { bare: true } : {};
      if (p.bare && p.to === 'out') bare.push([i, p.label]);
      if ((p.to === 'in') === (k >= 0)) { stood(p); return; }
      if (p.to === 'out') { fns.splice(k, 1); back(Object.assign({ op: 'function', label: p.label, to: 'in', at: k }, b), p); } else { place(fns, p.label, p.at); back(Object.assign({ op: 'function', label: p.label, to: 'out' }, b), p); }
    },
    functions(i, p) {
      if (!Array.isArray(p.to)) { bad.push({ op: i, why: 'the functions must be a list of labels' }); return; }
      listed = true;
      if (p.on != null && !force && p.on !== (st.fnRev || 0)) { changed.push({ op: i, functions: fns0.slice(), rev: st.fnRev || 0 }); return; }
      undo.push({ op: 'functions', to: fns.slice() });
      fns = [...new Set(p.to)];
    },
  };
  parts.forEach((p, i) => {
    if (!p || !Object.prototype.hasOwnProperty.call(OPS, p.op)) bad.push({ op: i, why: 'no such change' });
    else if (p.op !== 'functions' && !p.label) bad.push({ op: i, why: 'no function named' });
    else if ((p.op === 'check' || p.op === 'move') && !/^[A-Za-z0-9_-]{1,64}$/.test(p.id || '')) bad.push({ op: i, why: 'no check named' });
    else OPS[p.op](i, p);
  });
  if (!bad.length) bare.forEach(([i, l]) => { rows(l).slice().forEach((r) => OPS.check(i, { op: 'check', label: l, id: r.id, to: null })); if (lays[l] !== undefined) { OPS.layout(i, { op: 'layout', label: l, on: null, to: null }); placed.add(l); } });
  if (bad.length) return { done: false, bad };
  if (changed.length) return { done: false, changed: clone(changed) };
  const over = [], n = (L, path) => { const v = path.split('.').reduce((o, k) => (isObj(o) ? o[k] : undefined), L); return Array.isArray(v) ? v.length : 0; };
  wrote.forEach(([label, r]) => Object.entries(CHECK_PARTS).forEach(([k, most]) => { const c = r[k] ? (Array.isArray(r[k]) ? r[k].length : Object.keys(r[k]).length) : 0; if (c > most) over.push({ what: r.id === RULES ? 'rules' : k, label, id: r.id, n: c, most }); }));
  Object.entries(chk).forEach(([label, list]) => {
    const c = list.filter((r) => r.id !== RULES).length, c0 = (chk0[label] || []).filter((r) => r.id !== RULES).length;
    if (c > 50 && c > c0) over.push({ what: 'checks', label, n: c, most: 50 });
    if (size(list) > 1e6 && size(list) > size(chk0[label] || [])) over.push({ what: 'checks_bytes', label, n: size(list), most: 1e6 });
  });
  Object.entries(lays).forEach(([label, L]) => {
    if (L === lays0[label]) return;
    if (size(L) > 2e5 && size(L) > size(lays0[label] || {})) over.push({ what: 'layout_bytes', label, n: size(L), most: 2e5 });
    Object.entries(LAYOUT_PARTS).forEach(([k, most]) => { if (n(L, k) > most && n(L, k) > n(lays0[label], k)) over.push({ what: k, label, n: n(L, k), most }); });
  });
  if (over.length) return { done: false, over };
  const out = { done: true, undo: clone(undo.slice().reverse()) };
  if (dry) return Object.assign(out, { dry: true });
  // ---- made the board's
  const told = [], moved = [...new Set([...Object.keys(lays), ...Object.keys(lays0)])].filter((l) => !same(lays[l], lays0[l])).sort(), fnsMoved = !same(fns, fns0);
  if (fnsMoved) { st.functions = fns; st.fnRev = (st.fnRev || 0) + 1; told.push({ what: 'functions' }); }
  if (moved.length) { st.layouts = lays; st.revs = Object.assign({}, st.revs); moved.forEach((l) => { st.revs[l] = (st.revs[l] || 0) + 1; told.push({ what: 'layout', label: l, rev: st.revs[l] }); }); }
  if (listed) Object.assign(out, { functions: fns.slice(), fn_rev: st.fnRev || 0 });
  if (about.size) out.revs = Object.fromEntries([...about].map((l) => [l, (st.revs || {})[l] || 0]));
  if (placed.size) out.layouts = Object.fromEntries([...placed].map((l) => [l, (st.layouts || {})[l] === undefined ? null : clone(st.layouts[l])]));
  const labels = Object.keys(chk);
  if (labels.length) {
    st.checks = Object.assign({}, chk0); st.checkRevs = Object.assign({}, st.checkRevs);
    labels.forEach((l) => {
      if (same(chk[l], chk0[l] || [])) return;
      const list = chk[l].length <= 50 ? chk[l] : chk[l].filter((r) => r.id === RULES).concat(chk[l].filter((r) => r.id !== RULES));
      if (list.length) st.checks[l] = list; else delete st.checks[l];
      st.checkRevs[l] = (st.checkRevs[l] || 0) + 1;
      told.push({ what: 'checks', label: l });
    });
    out.checks = Object.fromEntries(labels.map((l) => [l, clone(st.checks[l] || [])]));
    out.marks = Object.fromEntries(labels.map((l) => [l, marksOf(st.checks[l])]));
    out.check_revs = Object.fromEntries(labels.map((l) => [l, st.checkRevs[l] || 0]));
  }
  Object.defineProperty(out, 'told', { value: told.map((t) => Object.assign(t, { client })), enumerable: false });
  return out;
}

module.exports = { change, mark, marksOf, layoutMark };
