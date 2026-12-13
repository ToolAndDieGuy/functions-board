// Bundles (0.28.0, lib/bundles.js): which boxes are wired exactly alike (the same arrows, of the same kinds, to and
// from the same boxes), the graph with each bundle as one box, a bundle's boxes as a grid in its tray, and where the
// trays are from where the boxes are now (a box moved away leaves its tray).
const { findBundles, bundledGraph, trayGrid, trayRects, BUNDLE_MIN, TRAY_HEAD, TRAY_PAD, TRAY_COLS_DOWN } = require('./lib/board-lib');
const { check } = require('./lib/check');

const E = (from, to, role) => ({ id: from + '>' + to, from, to, role });
// twelve settings read by one automation, three sensors starting it, two scripts it runs
const settings = Array.from({ length: 12 }, (_, i) => 'input_number.s' + i);
const keys = ['automation.flow', 'sensor.a', 'sensor.b', 'sensor.c', 'script.one', 'script.two', ...settings];
const edges = [
  ...settings.map((k) => E(k, 'automation.flow', 'condition')),
  ...['sensor.a', 'sensor.b', 'sensor.c'].map((k) => E(k, 'automation.flow', 'trigger')),
  E('automation.flow', 'script.one', 'call'), E('automation.flow', 'script.two', 'call'),
];

{
  const B = findBundles(keys, edges);
  check('boxes wired alike are a bundle', B.length === 1 && B[0].members.length === 12 && B[0].members.join() === settings.join(), B.map((b) => b.members.length));
  check('... with its one link: read by the automation', B[0].links.length === 1 && B[0].links[0].dir === 'out' && B[0].links[0].other === 'automation.flow' && B[0].links[0].role === 'condition', B[0].links);
  check('... named after its first box', B[0].id === 'bundle:' + settings[0], B[0].id);
  check('three alike to one box are not a bundle (four are)', BUNDLE_MIN === 4 && !B.some((b) => b.members.includes('sensor.a')), null);
  check('two scripts run by one automation are not a bundle', !B.some((b) => b.members.includes('script.one')), null);
}
{
  // the same boxes, but one of them also starts the automation: it's wired differently, so it's on its own
  const B = findBundles(keys, edges.concat([E(settings[3], 'automation.flow', 'trigger')]));
  check('a box with one more arrow leaves the bundle', B[0].members.length === 11 && !B[0].members.includes(settings[3]), B.map((b) => b.members.length));
  // read (condition) and changed (action) by the same box are different links
  const mixed = findBundles(['automation.x', 'light.a', 'light.b', 'light.c', 'light.d', 'light.e'], ['a', 'b', 'c'].map((s) => E('light.' + s, 'automation.x', 'condition')).concat(['d', 'e'].map((s) => E('automation.x', 'light.' + s, 'action'))));
  check('arrows of other kinds are other links: no bundle of three and two', mixed.length === 0, mixed);
}
{
  // three alike linked to two boxes are a bundle: they'd save four arrows
  const ks = ['switch.a', 'switch.b', 'switch.c', 'automation.m', 'script.s'];
  const es = ['a', 'b', 'c'].flatMap((s) => [E('switch.' + s, 'automation.m', 'trigger'), E('switch.' + s, 'script.s', 'condition')]);
  const B = findBundles(ks, es);
  check('three alike linked to two boxes are a bundle', B.length === 1 && B[0].members.length === 3 && B[0].links.length === 2, B);
  check('an arrow from a box to itself and boxes left out are ignored', findBundles(ks, es.concat([E('switch.a', 'switch.a', 'action')]), { skip: (k) => k === 'switch.b' }).length === 0, null);
}
{
  const B = findBundles(keys, edges), G = bundledGraph(keys, edges, B), b = B[0].id;
  check('the graph: each bundle is one box, in place of its first member', G.keys.includes(b) && !settings.some((k) => G.keys.includes(k)) && G.keys.length === keys.length - 11, G.keys);
  const one = G.edges.filter((e) => e.from === b);
  check('... its members\' twelve arrows are one, standing for them all', one.length === 1 && one[0].to === 'automation.flow' && one[0].of.length === 12 && one[0].bundle === b && one[0].id === b + '>automation.flow', one);
  check('... the other arrows as they were', G.edges.filter((e) => !e.of).length === 5, G.edges.length);
  // two bundles wired to each other (every one of four to every one of four): one arrow between them
  const xs = ['a', 'b', 'c', 'd'].map((s) => 'input_boolean.' + s), ys = ['a', 'b', 'c', 'd'].map((s) => 'automation.' + s);
  const es = xs.flatMap((x) => ys.map((y) => E(x, y, 'trigger')));
  const B2 = findBundles(xs.concat(ys), es), G2 = bundledGraph(xs.concat(ys), es, B2);
  check('two bundles wired every one to every one: one arrow for sixteen', B2.length === 2 && G2.edges.length === 1 && G2.edges[0].of.length === 16, G2.edges.map((e) => e.id));
  // a bundle with two links of different kinds to one box: two arrows, with ids of their own
  const ks = ['x.a', 'x.b', 'x.c', 'x.d', 'automation.z'], e2 = ['a', 'b', 'c', 'd'].flatMap((s) => [E('x.' + s, 'automation.z', 'trigger'), E('x.' + s, 'automation.z', 'condition')]);
  const G3 = bundledGraph(ks, e2, findBundles(ks, e2));
  check('two kinds of link to one box: two arrows, each its own id', G3.edges.length === 2 && new Set(G3.edges.map((e) => e.id)).size === 2, G3.edges.map((e) => e.id));
}
{
  const size = () => ({ w: 240, h: 62 }), g = trayGrid(settings, size, false);
  const xs = new Set([...g.at.values()].map((p) => p[0])), ys = new Set([...g.at.values()].map((p) => p[1]));
  check('left to right, the grid is narrow along the flow: a few columns', xs.size === 3 && ys.size === 4, [xs.size, ys.size]);
  check('... column by column, in the order given', g.at.get(settings[0])[0] === g.at.get(settings[3])[0] && g.at.get(settings[4])[0] > g.at.get(settings[0])[0], [...g.at.entries()].slice(0, 5));
  check('... every box inside the tray, under its heading', [...g.at.values()].every(([x, y]) => x >= TRAY_PAD && y >= TRAY_HEAD && x + 240 <= g.w - TRAY_PAD + 0.5 && y + 62 <= g.h - TRAY_PAD + 0.5), g);
  const many = Array.from({ length: 33 }, (_, i) => 'k' + i), d = trayGrid(many, size, true);
  check('top to bottom, a few rows at most this wide', new Set([...d.at.values()].map((p) => p[0])).size === TRAY_COLS_DOWN, d.w);
}
{
  // three boxes in a column, a tray around them; another box well away
  const at = { 'a.1': [0, 0], 'a.2': [0, 80], 'a.3': [0, 160], 'a.4': [0, 240] }, other = { key: 'o', x: 400, y: 0, w: 240, h: 62 };
  const boxOf = (k) => at[k] && { key: k, x: at[k][0], y: at[k][1], w: 240, h: 62 }, B = [{ id: 'bundle:a.1', members: ['a.1', 'a.2', 'a.3', 'a.4'], links: [] }];
  const all = () => Object.keys(at).map(boxOf).concat([other]);
  let T = trayRects(B, boxOf, all());
  check('a tray around its boxes, with room for its heading', T.length === 1 && T[0].x === -TRAY_PAD && T[0].y === -TRAY_HEAD && T[0].h === 240 + 62 + TRAY_HEAD + TRAY_PAD && T[0].members.length === 4, T);
  // one moved away, past the other box: it leaves the tray, the others keep it
  at['a.4'] = [800, 0];
  T = trayRects(B, boxOf, all());
  check('a box moved away leaves its tray; the rest keep theirs', T.length === 1 && T[0].members.join() === 'a.1,a.2,a.3', T.map((t) => t.members));
  // another box moved in among them: the tray can't be drawn around it, so the boxes past it leave
  other.x = 0; other.y = 120;
  T = trayRects(B, boxOf, all());
  check('no tray with another box inside it, nor with fewer than three boxes together', T.length === 0, T);
}

// The layout pieces 0.28.0 changed for big functions (lib/geometry.js, lib/wiring.js), held directly: level arrows
// squeezed between two rows are reported, more room asked for under a box is put there, four arrows leaving one side
// of a small box start 10 px apart, and a box wider than a row (top to bottom) can't hang the layout.
const { laneSpread, layeredOnce, spreadEnds, ROWG } = require('./lib/board-lib');
{
  // two level runs between a box above (bottom at 62) and one below (top at 80): 18 px, room for none 16 apart
  const run = (y) => [[-60, 300], [-40, 300], [-40, y], [450, y], [450, 300], [470, 300]];
  const routes = [run(70), run(72)], short = [];
  laneSpread(routes, [[null, null], [null, null]], [{ x: 0, y: 0, w: 400, h: 62 }, { x: 0, y: 80, w: 400, h: 62 }], short);
  const lv = short.filter((s) => s.a === 1);
  check('level arrows squeezed between two rows are reported, with where and how much more room', lv.length === 1 && lv[0].y > 62 && lv[0].y < 80 && lv[0].lo <= 0 && lv[0].hi >= 400 && lv[0].need > 10, short);
}
{
  // three boxes in one column feeding a fourth: more room under the first of them
  const size = () => ({ w: 240, h: 62 }), keys = ['a', 'b', 'c', 'z'], edges = ['a', 'b', 'c'].map((k) => ({ id: k + '>z', from: k, to: 'z', role: 'trigger' }));
  const gaps = (res) => { const ys = ['a', 'b', 'c'].map((k) => res.get(k).y).sort((p, q) => p - q); return [Math.round(ys[1] - ys[0] - 62), Math.round(ys[2] - ys[1] - 62)]; };
  const before = gaps(layeredOnce(keys, edges, size)), after = gaps(layeredOnce(keys, edges, size, undefined, 0, [[40]]));
  check('more room asked for under a box in a column is put there, and only there', before[0] === ROWG && after[0] === ROWG + 40 && after[1] === before[1], { before, after });
}
{
  // four arrows of one kind leaving the right side of a small box (40 px tall) for four boxes
  const a = { key: 's', x: 0, y: 0, w: 204, h: 40 }, to = [0, 1, 2, 3].map((i) => ({ key: 't' + i, x: 400, y: i * 100 - 150, w: 240, h: 62 }));
  const geo = spreadEnds(to.map((b, i) => ({ e: { id: 's>t' + i, from: 's', to: 't' + i, role: 'action' }, a, b, s: ['r', 'l'], fa: 0.5, fb: 0.5 })));
  const ys = geo.map((g) => g.fa * 40).sort((p, q) => p - q), gap = Math.min(...ys.slice(1).map((y, i) => y - ys[i]));
  check('four arrows leaving one side of a small box start at least 10 px apart', gap >= 10 - 1e-9 && ys[0] >= 0 && ys[3] <= 40, ys);
}
{
  // a box wider than a row of a function laid out top to bottom (a bundle's tray, say): the layout ends
  const { spawnSync } = require('child_process'), path = require('path');
  const code = `const { layeredOnce } = require(${JSON.stringify(path.join(__dirname, 'lib', 'board-lib.js'))});
    const r = layeredOnce(['a', 'b'], [{ id: 'a>b', from: 'a', to: 'b', role: 'trigger' }], (k) => ({ w: 62, h: k === 'b' ? 2600 : 240 }), undefined, 2000);
    process.stdout.write(r.has('a') && r.has('b') ? 'ok' : 'no');`;
  const out = spawnSync(process.execPath, ['-e', code], { timeout: 20000, encoding: 'utf8' });
  check('a box wider than a row doesn\'t hang the layout (top to bottom)', out.stdout === 'ok', { status: out.status, signal: out.signal, err: (out.stderr || '').slice(-300) });
}

// ---- connectors (0.30.0, lib/connectors.js): which arrows are long, on the graph before any layout
{
  const { longArrows, LONG_SPAN, LONG_BACK } = require('./lib/board-lib');
  // a chain sensor → automation → script → light → helper, with arrows that skip ahead and run back
  const ks = ['binary_sensor.door', 'automation.a', 'script.b', 'light.c', 'input_boolean.d'];
  const chain = [E(ks[0], ks[1], 'trigger'), E(ks[1], ks[2], 'call'), E(ks[2], ks[3], 'action'), E(ks[3], ks[4], 'action')];
  const skip2 = E(ks[1], ks[3], 'action'), skip3 = E(ks[0], ks[4], 'action'), back1 = E(ks[3], ks[2], 'call'), back3 = E(ks[4], ks[1], 'condition');
  const skip3b = E(ks[1], ks[4], 'action'), back2 = E(ks[3], ks[1], 'call');
  const L = longArrows(ks, chain.concat([skip2, skip3, skip3b, back1, back2, back3]));
  check('connectors: an arrow skipping three columns or more is long; one skipping two isn\'t; the chain\'s own arrows aren\'t',
    LONG_SPAN === 3 && L.has(skip3.id) && L.has(skip3b.id) && !L.has(skip2.id) && chain.every((e) => !L.has(e.id)), [...L]);
  check('connectors: an arrow running back two columns or more is long; one running back one isn\'t',
    LONG_BACK === 2 && L.has(back3.id) && L.has(back2.id) && !L.has(back1.id), [...L]);
  // a starting point sits just before the box it leads to, as in the layout: a setting read three steps in isn't long
  const late = E('input_number.limit', ks[3], 'condition');
  const L2 = longArrows(ks.concat('input_number.limit'), chain.concat([late]));
  check('connectors: a starting point is placed just before what it leads to, so its arrow isn\'t long', !L2.has(late.id), [...L2]);
  check('connectors: nothing long in a function without far arrows', longArrows(ks, chain).size === 0, null);
}
