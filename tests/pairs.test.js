// Two tellings of the same things, paired (lib/pairs.js), held to the cases the integration's twin is (pairs.py). Run: node --test tests/pairs.test.js
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const cases = require('./shared/pairs.json');

const got = (c) => { const a = c.these.map(([t, n]) => ({ t, n })), b = c.those.map(([t, n]) => ({ t, n })); return Object.fromEntries([...L.pairUp(a, b, c.near, { name: (x) => x.n })].map(([x, y]) => [a.indexOf(x), b.indexOf(y)])); };
for (const c of cases) check(`paired as the integration pairs them: ${c.what}`, JSON.stringify(Object.entries(got(c)).sort()) === JSON.stringify(Object.entries(c.pairs).sort()), got(c));
const a = [{ t: 0, k: 'door' }], b = [{ t: 100, k: 'sprinkler' }, { t: 900, k: 'door' }];
check('only what can be the same thing at all is paired, however near the other is', L.pairUp(a, b, 1000, { same: (x, y) => x.k === y.k }).get(a[0]) === b[1]);
check('a time of another name, and many of them', (() => { const x = Array.from({ length: 800 }, (_, i) => ({ when: i * 1000 })), y = x.map((e) => ({ when: e.when + 300 })).reverse(); const m = L.pairUp(x, y, 400, { t: (e) => e.when }); return m.size === 800 && [...m].every(([p, q]) => q.when - p.when === 300); })());
