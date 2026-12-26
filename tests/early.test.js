// Trouble seen early (0.39.0): what the page adds to the integration's answer (lib/early.js). When something is not as usual is
// the integration's to say: tests/backend/test_early.py.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const H = 36e5, D = 864e5, NOW = Date.parse('2026-12-25T20:00:00Z');

// ---- the answer, in the page's clock
const got = { now: NOW / 1000 - 5, found: [{ kind: 'stopped', id: 'automation.a', since: NOW / 1000 - 4 * 86400, every: 86400, long: 90000, edited: null, sig: 's1' }, { kind: 'slower', id: 'automation.b', t: NOW / 1000 - 3600, secs: 120, usual: 5, sig: 'c1' }],
  failed: { 'automation.c': { edited: NOW / 1000 - 600 } }, runs: { 'automation.b': [[NOW / 1000 - 7200, 4, 'finished'], [NOW / 1000 - 3600, 120]] } };
const e = L.earlyIn(got, NOW);
check('the integration\'s answer is read in the page\'s own clock: times in ms, moved by how far the two clocks differ', e.found[0].since === NOW - 4 * D + 5000 && e.found[0].every === D && e.found[0].edited === null && e.found[1].t === NOW - H + 5000 && e.found[1].secs === 120, e.found);
check('... with since when one has failed, and each automation\'s runs with how each ended', e.failed.get('automation.c').edited === NOW - 6e5 + 5000 && JSON.stringify(e.runs.get('automation.b').map((r) => [r.secs, r.how])) === '[[4,"finished"],[120,null]]', [...e.runs]);
check('... and nothing answered is nothing found', L.earlyIn(null, NOW).found.length === 0 && L.earlyIn(null, NOW).runs.size === 0);

// ---- one run beside its own
const runs = Array.from({ length: 9 }, (_, i) => ({ t: NOW - (10 - i) * D, secs: 4 + (i % 3) }));
check('a run of History\'s far longer than that automation\'s own is said, with what is usual', JSON.stringify(L.slowRun(runs, NOW - H, 120)) === '{"usual":5}' && L.slowRun(runs, NOW - H, 12) === null && L.slowRun(runs.slice(0, 5), NOW - H, 120) === null);

// ---- intended
const f = e.found[0], aside = (sig) => ({ 'stopped|automation.a': { level: 'meant', sig } });
check('intended: for the finding the word was about, by the integration\'s own mark; another quiet is another question', !!L.earlyMeant(f, aside('s1')) && !L.earlyMeant(Object.assign({}, f, { sig: 's2' }), aside('s1')) && !L.earlyMeant(f, {}));
