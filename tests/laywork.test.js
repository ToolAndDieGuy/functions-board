// Layout and routing as jobs (0.37.0, lib/laywork.js): a job is plain data, done anywhere it gives what the page's
// own call gives, the page's switches travel with it, and results are kept by the job's text.
const { layered, orthoAll, arrowGeo, orthoSides, setCurved, PROTO, layPack, layRun, layUnpack, routePack, routeRun, routeApply, jobKey, layBig, routeBig, LAY_ASYNC, ROUTE_ASYNC, JobCache } = require('./lib/board-lib');
const { check } = require('./lib/check');

function rnd(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function graph(n, seed) {
  const r = rnd(seed), keys = [...Array(n)].map((_, i) => 'k' + i), edges = [];
  let id = 0;
  for (let i = 0; i < n; i++) for (let d = 0; d < 2; d++) {
    if (r() < 0.35) continue;
    const j = r() < 0.1 ? Math.floor(r() * n) : Math.min(n - 1, i + 1 + Math.floor(r() * 4));
    if (j !== i) edges.push({ id: 'e' + id++, from: keys[i], to: keys[j], role: ['trigger', 'action', 'condition'][Math.floor(r() * 3)], more: { not: 'needed' } });
  }
  const sizes = new Map(keys.map((k, i) => [k, { key: k, w: 180 + (i % 3) * 20, h: 48 + (i % 2) * 16, extra: () => 1 }]));
  return { keys, edges, size: (k) => sizes.get(k), kind: (k) => (+k.slice(1) % 5 === 0 ? 'Helpers' : '') };
}
// Maps (and what hangs on a Map) as plain text, to compare two results
const plain = (v) => JSON.stringify(v, (k, x) => (x instanceof Map ? { map: [...x], more: Object.fromEntries(Object.keys(x).map((p) => [p, x[p]])) } : x));
const far = (job) => JSON.parse(JSON.stringify(job));   // as it arrives in a worker: a copy, nothing shared

{
  let same = 0, n = 0, clone = 0, keys = 0;
  for (const [size, seed, vert] of [[6, 1, false], [14, 2, false], [14, 3, true], [30, 4, false], [30, 5, true], [45, 6, false]]) {
    const g = graph(size, seed), direct = layered(g.keys, g.edges, g.size, g.kind, vert);
    const job = layPack(g.keys, g.edges, g.size, g.kind, vert), res = layRun(far(job));
    n++;
    if (plain(layUnpack(far(res))) === plain(direct)) same++;
    if (plain(structuredClone(res)) === plain(res) && plain(structuredClone(job)) === plain(job)) clone++;
    if (jobKey(job) === jobKey(layPack(g.keys, g.edges, g.size, g.kind, vert))) keys++;
  }
  check('a layout done as a job gives what the page\'s own call gives: places, waypoints, columns, headings (six shapes, both directions)', same === n, { same, n });
  check('a job and its result are plain data: they cross to a worker and back unchanged', clone === n, { clone, n });
  check('the same boxes, arrows, sizes and switches are the same job', keys === n, { keys, n });
  const g = graph(14, 2), job = layPack(g.keys, g.edges, g.size, g.kind, false);
  check('a job carries only what the layout reads: no functions, nothing else of an arrow or a box', !/needed|extra/.test(jobKey(job)) && job.edges.every((e) => Object.keys(e).join() === 'id,from,to,role'));
  check('the layout it gives back is a Map like layered\'s, with its waypoints a Map too', layUnpack(layRun(job)) instanceof Map && layUnpack(layRun(job)).routes instanceof Map);
  const other = (f) => jobKey(f()) !== jobKey(job);
  check('another size, another arrow, another heading or the other direction is another job',
    other(() => layPack(g.keys, g.edges, (k) => (k === 'k3' ? { w: 300, h: 48 } : g.size(k)), g.kind, false)) && other(() => layPack(g.keys, g.edges.slice(1), g.size, g.kind, false))
    && other(() => layPack(g.keys, g.edges, g.size, () => '', false)) && other(() => layPack(g.keys, g.edges, g.size, g.kind, true)));
  check('an arrow\'s services go with it when it has any (the layout reads them)', (layPack(['a', 'b'], [{ id: 'e', from: 'a', to: 'b', role: 'call', svcs: ['x.y'] }], () => ({ w: 1, h: 1 }), null, false).edges[0].svcs || []).join() === 'x.y');
}

{
  // the page's switches travel with the job: curved arrows change the layout's gaps and the routes
  const g = graph(20, 9);
  setCurved(true);
  const direct = layered(g.keys, g.edges, g.size, g.kind, false), job = layPack(g.keys, g.edges, g.size, g.kind, false);
  setCurved(false);
  const straight = layPack(g.keys, g.edges, g.size, g.kind, false);
  check('curved arrows are part of the job', job.curved === true && straight.curved === false && jobKey(job) !== jobKey(straight));
  const res = layRun(far(job));
  check('a job packed with curved arrows is laid out with them wherever it runs, whatever is set there', plain(layUnpack(res)) === plain(direct) && plain(layUnpack(res)) !== plain(layUnpack(layRun(straight))), null);
  check('... and the place it ran in has its own switches back afterwards', PROTO().ortho === true);
  setCurved(true);
  layRun(far(straight));
  check('... also when the job was the other way round', PROTO().ortho === false);
  setCurved(false);
}

{
  const routesOf = (g, vert, moved) => {
    const auto = layered(g.keys, g.edges, g.size, g.kind, vert);
    const box = new Map(g.keys.map((k) => { const s = g.size(k), p = auto.get(k); return [k, { key: k, x: p.x, y: p.y, w: s.w, h: s.h, node: { big: 'object' } }]; }));
    if (moved) moved(box);
    const mk = () => arrowGeo(g.edges.filter((e) => e.from !== e.to), (k) => box.get(k), orthoSides);
    const way = (e) => auto.routes.get(e.id) || null, boxes = [...box.values()];
    return { mk, way, boxes };
  };
  let same = 0, n = 0, ends = 0, clone = 0;
  const cases = [[graph(10, 11)], [graph(24, 12)], [graph(40, 13)], [graph(24, 14), false, (box) => { [...box.values()].forEach((b, i) => { if (i % 3 === 0) { b.x = 40; b.y = i * 90; } }); }]];
  for (const [g, vert, moved] of cases) {
    const R = routesOf(g, !!vert, moved), g1 = R.mk(), g2 = R.mk();
    const direct = orthoAll(g1, (e, sd) => (sd[0] === 'r' && sd[1] === 'l' && R.way(e)) || null, R.boxes);
    const job = routePack(g2, R.way, R.boxes), res = routeRun(far(job)), got = routeApply(g2, far(res));
    n++;
    if (plain([got.routes, got.owners, got.hops, got.dots, got.tags]) === plain([direct.routes, direct.owners, direct.hops, direct.dots, direct.tags])) same++;
    if (plain(g2.map((x) => [x.s, x.fa, x.fb])) === plain(g1.map((x) => [x.s, x.fa, x.fb]))) ends++;
    if (plain(structuredClone(res)) === plain(res)) clone++;
  }
  check('the arrows\' routes done as a job are what the page\'s own call gives: routes, shared lines, hops, dots (four boards, one with boxes stacked in a column)', same === n, { same, n });
  check('... and the page\'s arrows end where the router left them (an end turned to another side, spread again)', ends === n, { ends, n });
  check('a routes job\'s result is plain data', clone === n, { clone, n });
  const g = graph(10, 11), R = routesOf(g, false), job = routePack(R.mk(), R.way, R.boxes);
  check('a routes job has each box once, by its place and size only', job.boxes.length === g.keys.length && !/big/.test(jobKey(job)) && job.boxes.every((b) => b.length === 4));
  const R2 = routesOf(g, false, (box) => { box.get('k1').x += 7; });
  check('a box moved is another job; nothing moved is the same one', jobKey(routePack(R2.mk(), R2.way, R2.boxes)) !== jobKey(job) && jobKey(routePack(R.mk(), R.way, R.boxes)) === jobKey(job));
  {
    // an arrow given a waypoint by the layout goes by it, there as here
    const A = { x: 0, y: 0, w: 200, h: 56 }, B = { x: 800, y: 0, w: 200, h: 56 }, e = { id: 'a>b', from: 'a', to: 'b', role: 'action' }, bx = (k) => (k === 'a' ? A : B);
    const way = [[400, 300, 200]], mk2 = () => arrowGeo([e], bx, orthoSides);
    const with1 = orthoAll(mk2(), () => way, [A, B]).routes, without = orthoAll(mk2(), () => null, [A, B]).routes;
    const g3 = mk2(), got = routeApply(g3, routeRun(far(routePack(g3, () => way, [A, B])))).routes;
    check('an arrow with a waypoint from the layout goes by it in a job as on the page', JSON.stringify(with1) !== JSON.stringify(without) && JSON.stringify(got) === JSON.stringify(with1), { got, with1 });
    // boxes stacked with one between: the router turns the arrow's ends to the sides; the page's arrow is told
    const T1 = { x: 0, y: 0, w: 200, h: 56 }, M = { x: 0, y: 150, w: 200, h: 56 }, T2 = { x: 0, y: 300, w: 200, h: 56 }, by = (k) => (k === 'a' ? T1 : T2);
    const g4 = arrowGeo([e], by, orthoSides), g5 = arrowGeo([e], by, orthoSides), was = g5[0].s.join('');
    orthoAll(g4, () => null, [T1, M, T2]);
    routeApply(g5, routeRun(far(routePack(g5, () => null, [T1, M, T2]))));
    check('an arrow whose ends the router turned to other sides (a box stands between two stacked ones) is told so', was !== 'rl' && g4[0].s.join('') === 'rl' && g5[0].s.join('') === 'rl', { was, direct: g4[0].s, job: g5[0].s });
  }
  const hops = routeApply(R.mk(), routeRun(job)).hops;
  check('hops come back as the Maps the board draws from', hops.every((m) => m instanceof Map));
}

{
  const small = { keys: Array(20).fill('k'), edges: Array(30).fill({}) }, big = { keys: Array(60).fill('k'), edges: Array(LAY_ASYNC - 60).fill({}) };
  check('a layout is big from ' + LAY_ASYNC + ' boxes and arrows together; a home\'s usual function is not', layBig(big) && !layBig(small) && !layBig(null));
  check('routes are big from ' + ROUTE_ASYNC + ' arrows', routeBig({ geo: Array(ROUTE_ASYNC).fill(0) }) && !routeBig({ geo: Array(ROUTE_ASYNC - 1).fill(0) }) && !routeBig(null));
  const c = new JobCache(3);
  c.set('a', 1); c.set('b', 2); c.set('c', 3);
  check('results are kept by their job\'s text', c.get('a') === 1 && c.has('b') && c.get('nope') === undefined);
  c.set('d', 4);
  check('past its size the least lately used goes (b: a was read since)', !c.has('b') && c.has('a') && c.has('c') && c.has('d') && c.size === 3);
  c.set('a', 9);
  check('set again, a result is the new one and the latest used', c.get('a') === 9 && c.size === 3);
  c.clear();
  check('cleared, nothing is kept', c.size === 0 && !c.has('a'));
}
