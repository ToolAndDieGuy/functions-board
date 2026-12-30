// Whether what came of a check on this page still stands (0.39.0b16, lib/confirm.js): every order in which it can be run, told, answered,
// answered late or never, changed at home and tried by hand, a few steps deep, each held to what must always hold. Six faults in five rounds
// were one such order each. A board and its integration are played here in a few lines: the integration's list of answers comes through
// Latest, as lib/boardsync.js takes it. What fails is printed as the steps that lead there. Run: node --test tests/confirm.test.js
const { Confirms, Latest } = require('./lib/board-lib');
const { check } = require('./lib/check');

const MAX = 2, OF = 'as written';
/* s: { home: what Home Assistant has now (a number: every change is another), back: a change puts back what was, page: what the page thinks it
   has, conf, looks, kept: { id: what the integration's kept answer is of }, look, shown: { id: the page's copy: is it still so }, wire: [{ t: what
   told() gave, at: { id: what it was run on }, answer }], timer }. applied: what the page heard last of each id, for what is held to it */
const fresh = (ids) => ({ ids, home: 0, page: 0, at: null, looks: new Map(), kept: {}, look: 0, shown: {}, wire: [], news: [], said: 0, others: 0, timer: false, applied: {}, changes: 0, lost: 0, pressed: 0 });
const conf = (s) => { const c = new Confirms(MAX, s.at || undefined); s.at = c.at; return c; };
const latest = (s) => Object.assign(new Latest(), { of: s.looks });
const key = (id, on) => id + '@' + on;
// (0.39.0b16, an outside audit, A) shown: { id: { run: which run the integration keeps of it, current: whether it still counts } }, as the page
// has it. What came of a check here is held against it, in the one place
const stands = (s, id) => (conf(s).stands(id, OF, 'p' + s.page, s.shown[id] || null) ? 'here' : s.shown[id] && s.shown[id].current ? 'kept' : null);
const list = (z) => Object.fromEntries(Object.entries(z.kept).map(([k, v]) => [k, { run: key(k, v), current: v === z.home }]));

// what the page does, as ui/problems.js does it
function run(s, ids, all) {
  const c = conf(s), aside = (id) => c.aside(id, OF, s.shown[id] || null);
  // (put aside by a run the integration keeps: everything is read anew first, once)
  if (!all && ids.some((id) => aside(id) === 'first')) s.page = s.home;
  const todo = ids.filter((id) => all || (stands(s, id) !== 'here' && aside(id) !== 'same' && !c.rests(id, OF, 'p' + s.page)));
  if (!todo.length) return;
  todo.forEach((id) => c.ran(id, { of: OF, on: 'p' + s.page, key: key(id, s.page), x: {} }));
  const tell = todo.filter((id) => all || aside(id) !== 'same');
  if (tell.length) s.wire.push({ t: c.told(tell), on: s.page, answer: null });
}
function heard(s, w, a) {
  const c = conf(s);
  if (a && latest(s).take('l', a.look)) s.shown = { ...a.shown };
  c.heard(w.t, (id) => (a ? a.said[id] : null), (id) => (a && a.said[id] === 'took' ? key(id, w.on) : null));
  w.t.rows.forEach(([id]) => {
    const p = s.applied[id] || { n: 0, no: false };
    if (w.t.n < p.n || (!a && !p.no)) return;
    // (taken: for what was run then. no: what was said last of anything that ran, unless it was taken for just what is here)
    const same = !c.last(id) || c.last(id).key === key(id, w.on);
    s.applied[id] = { n: w.t.n, no: !a ? p.no : a.said[id] === 'other' ? true : a.said[id] === 'took' && same ? false : p.no };
  });
  s.timer = c.tries() > 0;
}
// every step there is from here: [its name, what it does]
function steps(s) {
  const out = [];
  if (s.changes < 2) out.push(['home changes', (z) => { z.home++; z.changes++; }]);
  if (s.home && s.changes < 3) out.push(['home is as it was', (z) => { z.home--; z.changes++; }]);
  if (s.page !== s.home) out.push(['the page hears of it', (z) => { z.page = z.home; run(z, z.ids); }]);
  if (s.wire.length < 3) {
    out.push(['run', (z) => run(z, z.ids)]);
    if (s.pressed < 2) s.ids.forEach((id) => out.push(['press ' + id, (z) => { const c = conf(z); if (c.waiting(id, OF, 'p' + z.page) === 'left') { z.page = z.home; c.afresh(id); } z.pressed++; run(z, [id], true); }]));
  }
  // (0.39.0b16) another board runs one and the integration keeps that; and the integration tells every board how they stand, which it does
  // after each of these and after a change at home, whether this page heard of that change or not. Such news comes when it comes
  if (s.others < 2 && s.news.length < 2) s.ids.forEach((id) => out.push([`another board runs ${id}`, (z) => { z.kept[id] = z.home; z.others++; z.said = z.home; z.news.push({ look: ['a', ++z.look], shown: list(z) }); }]));
  if (s.said !== s.home && s.look && s.news.length < 2) out.push(['the integration tells how they stand', (z) => { z.said = z.home; z.news.push({ look: ['a', ++z.look], shown: list(z) }); }]);
  s.news.forEach((x, i) => out.push([`news ${x.look[1]} comes`, (z) => { const [a] = z.news.splice(i, 1); if (latest(z).take('l', a.look)) z.shown = { ...a.shown }; run(z, z.ids); }]));
  if (s.timer) out.push(['the moment to try again', (z) => { z.timer = false; z.page = z.home; conf(z).due(); run(z, z.ids); }]);
  s.wire.forEach((w, i) => {
    if (!w.answer) {
      // (it takes one whose run was of what there is; each answer says how all of them stand)
      out.push([`the integration looks at ${w.t.n}`, (z) => {
        const said = {};
        z.wire[i].t.rows.forEach(([id]) => { if (z.wire[i].on === z.home) { z.kept[id] = z.home; said[id] = 'took'; } else said[id] = 'other'; });
        z.wire[i].answer = { said, look: ['a', ++z.look], shown: list(z) }; z.said = z.home;
      }]);
    } else out.push([`answer ${w.t.n} comes`, (z) => { const [x] = z.wire.splice(i, 1); heard(z, x, x.answer); }]);
    if (s.lost < 3) out.push([`answer ${w.t.n} is lost`, (z) => { const [x] = z.wire.splice(i, 1); z.lost++; heard(z, x, null); }]);
  });
  return out;
}
// what must hold, wherever it is
function wrong(s, before, name) {
  const c = conf(s);
  for (const id of s.ids) {
    const st = stands(s, id), a = s.applied[id] || { no: false }, w = c.waiting(id, OF, 'p' + s.page);
    if (st === 'here' && a.no) return `refused, and ${id} stands by what came of it here`;
    // (nothing on its way, no moment coming, and not said)
    const q = c.at.ids.get(id);
    if (c.refused(id, OF) && q.q.how !== 'left' && !s.timer && !s.wire.some((x) => x.t.rows.some(([y]) => y === id))) return `${id} waits for nothing`;
    if (c.refused(id, OF) && !st && !w && c.last(id).on === 'p' + s.page) return `refused, and nothing is said of ${id}`;
    if (q && q.q.how === 'again' && q.q.tries > MAX) return `${id} is tried without end`;
  }
  // (at rest, with all of it heard and nothing lost: what stands is so)
  if (!s.wire.length && !s.timer && s.page === s.home && !s.lost && s.look && s.kept && name.startsWith('answer') && s.ids.some((id) => stands(s, id) === 'here' && c.last(id).key !== key(id, s.home))) return 'at rest, and what stands is of something else';
  // (0.39.0b16, an outside audit, A) with everything the integration said heard: what stands by a run of this page is the very run the integration
  // keeps, and that one counts. Whether this page ever heard of the change at home is no part of it: it had missed one, and showed "passes"
  // beside the failure that every other board had
  if (!s.wire.length && !s.news.length && s.said === s.home && s.look && (s.looks.get('l') || [])[1] === s.look) for (const id of s.ids) {
    if (stands(s, id) === 'here' && s.kept[id] != null && (s.kept[id] !== s.home || c.last(id).key !== key(id, s.kept[id]))) return `all is heard, and ${id} stands by a run that isn't the one kept and counted`;
  }
  // what is said of one changes nothing of another
  if (before && /^press /.test(name)) { const o = s.ids.find((id) => id !== name.slice(6)); if (o && stands(before, o) === 'here' && stands(s, o) !== 'here' && before.page === s.page) return `${o} changed with ${name}`; }
  if (before && /^answer .*(comes|lost)$/.test(name)) {
    const w = before.wire.find((x) => !s.wire.some((y) => y.t.n === x.t.n));
    const o = s.ids.find((id) => !w.t.rows.some(([y]) => y === id));
    if (o && JSON.stringify(conf(before).at.ids.get(o)) !== JSON.stringify(c.at.ids.get(o))) return `${o} changed with an answer that isn't about it`;
    // an answer older than one heard already changes nothing
    const old = w.t.rows.map(([id]) => id).filter((id) => before.applied[id] && before.applied[id].n > w.t.n).find((id) => JSON.stringify(before.at.ids.get(id)) !== JSON.stringify(c.at.ids.get(id)));
    if (old) return `an old answer changed ${old}`;
    if (w.answer && before.looks.get('l') && before.looks.get('l')[1] > w.answer.look[1] && JSON.stringify(before.shown) !== JSON.stringify(s.shown)) return 'an old list of answers was put over a newer one';
  }
  return null;
}
const text = (s) => JSON.stringify(s, (k, v) => (v instanceof Map ? [...v] : v));
// every state that can be reached in so many steps, each once
function play(ids, deep) {
  let now = [[fresh(ids), []]];
  const seen = new Set(), bad = new Map();
  let n = 0;
  for (let d = 0; d < deep && now.length; d++) {
    const next = [];
    for (const [s, path] of now) for (const [name, go] of steps(s)) {
      const z = structuredClone(s);
      go(z); n++;
      const no = wrong(z, s, name), way = [...path, name];
      if (no) { if (!bad.has(no)) bad.set(no, way); continue; }
      const k = text(z);
      if (!seen.has(k)) { seen.add(k); next.push([z, way]); }
    }
    now = next;
  }
  return { n, states: seen.size, bad: [...bad].map(([what, way]) => ({ what, way: way.join(' > ') })) };
}

{
  const one = play(['a'], +process.env.FB_DEEP || 9), two = play(['a', 'b'], (+process.env.FB_DEEP || 9) - 3);
  if (process.env.FB_DEEP) console.log(one, two);
  check('0.39.0b16 one check, every order of runs, answers and changes: what was refused never stands until it is taken', one.states > 5000 && !one.bad.length, one);
  check('0.39.0b16 two checks: the same, and neither is touched by what is said of the other', two.states > 1000 && !two.bad.length, two);
}
