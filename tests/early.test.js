// Trouble seen early (0.39.0, lib/early.js): each automation held to its own usual.
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const MIN = 6e4, H = 36e5, D = 864e5, NOW = Date.parse('2026-12-25T20:00:00Z');
const daily = (days, quiet, secs = 2) => Array.from({ length: days }, (_, i) => ({ t: NOW - quiet - (days - 1 - i) * D, secs }));
const item = (more) => Object.assign({ id: 'automation.a', on: true, runs: [], going: false, last: null, made: NOW - 60 * D, edited: null, blind: [], traces: [] }, more);
const at = (x) => L.earlyOf(item(x), NOW), kind = (x) => (at(x) || {}).kind || null;

// ---- gone quiet
check('a daily automation quiet for four days is seen; for a day and a half it isn\'t', kind({ runs: daily(8, 4 * D) }) === 'stopped' && kind({ runs: daily(8, 1.5 * D) }) === null, at({ runs: daily(8, 4 * D) }));
check('... it says since when, and what is usual for it', at({ runs: daily(8, 4 * D) }).since === NOW - 4 * D && at({ runs: daily(8, 4 * D) }).every === D);
const weekly = Array.from({ length: 6 }, (_, i) => ({ t: NOW - 6 * D - (5 - i) * 7 * D, secs: 1 }));
check('a weekly one six days quiet is as usual, and so is one with a long gap of its own', kind({ runs: weekly }) === null && kind({ runs: [...daily(5, 20 * D), ...daily(3, 4 * D)] }) === null);
check('too few runs, or all in one day, are no rhythm', kind({ runs: daily(5, 10 * D) }) === null && kind({ runs: Array.from({ length: 9 }, (_, i) => ({ t: NOW - 10 * D - i * MIN, secs: 1 })).reverse() }) === null);
const ed = at({ runs: daily(8, 1.6 * D), edited: NOW - 1.5 * D });
check('quiet since it was changed: seen sooner, and the change is named', !!ed && ed.kind === 'stopped' && ed.edited === NOW - 1.5 * D && kind({ runs: daily(8, 1.6 * D), edited: NOW - 5 * D }) === null, ed);
check('turned off, or nobody listening in that time: nothing is said', kind({ runs: daily(8, 4 * D), on: false }) === null && kind({ runs: daily(8, 4 * D), blind: [[NOW - 3 * D, NOW - 2 * D]] }) === null);
check('a stretch off before the last run doesn\'t matter', kind({ runs: daily(8, 4 * D), blind: [[NOW - 9 * D, NOW - 8 * D]] }) === 'stopped');

// ---- nothing gets through
const shut = (n, step = 'condition/0', more) => Array.from({ length: n }, (_, i) => Object.assign({ start: NOW - i * H, exec: 'failed_conditions', step }, more));
check('set off again and again, stopped each time by one condition, for more than a week: which one, and since when', JSON.stringify([at({ last: NOW - 30 * D, traces: shut(5) })].map((x) => [x.kind, x.step, x.since])) === JSON.stringify([['blocked', 'condition/0', NOW - 30 * D]]));
check('... not when it got through within the week, or one of them did, or nothing has set it off lately', kind({ last: NOW - 5 * D, traces: shut(5) }) === null && kind({ last: NOW - 30 * D, traces: [...shut(4), { start: NOW - 9 * H, exec: 'finished' }] }) === null && kind({ last: NOW - 30 * D, traces: shut(5).map((t) => Object.assign({}, t, { start: t.start - 8 * D })) }) === null);
check('... never through at all: from when it was made', at({ last: null, traces: shut(3) }).made === NOW - 60 * D && kind({ last: null, made: NOW - 2 * D, traces: shut(3) }) === null);
check('... stopped by different ones: said without naming one', at({ last: NOW - 30 * D, traces: [...shut(2), ...shut(2, 'condition/1')] }).step === null);
check('... one that waits as long as this between runs is as usual', kind({ last: NOW - 10 * D, runs: [{ t: NOW - 30 * D, secs: 1 }, { t: NOW - 10 * D, secs: 1 }], traces: shut(5) }) === null);

// ---- slower than itself
const slow = (secs, before = 4, n = 9) => ({ runs: [...daily(n, H + D).map((r, i) => ({ t: r.t, secs: before + (i % 3) })), { t: NOW - H, secs }] });
check('a run much longer than its own: how long, and what is usual', at(slow(120)).kind === 'slower' && at(slow(120)).secs === 120 && at(slow(120)).usual === 5, at(slow(120)));
check('one that always takes long isn\'t slow, nor one a little longer, nor one with little to go by', kind(slow(3700, 3600)) === null && kind(slow(20)) === null && kind(slow(120, 4, 6)) === null);
check('one that is sometimes long isn\'t either', kind({ runs: [...daily(9, H + D).map((r, i) => ({ t: r.t, secs: i === 4 ? 600 : 5 })), { t: NOW - H, secs: 700 }] }) === null);
const going = at({ going: true, runs: [...daily(9, H + D), { t: NOW - 40 * MIN, secs: null }] });
check('one still going far past its usual is said while it goes', !!going && going.kind === 'slower' && going.going && going.secs === 2400, going);
check('several at once (how long isn\'t known) say nothing', kind({ runs: [...daily(9, H + D), { t: NOW - H, secs: -1 }] }) === null);

// ---- failing since a change
const T = (h, exec) => ({ start: NOW - h * H, exec });
check('failing since it was changed: every run since, and the one before didn\'t', !!L.failedSince({ edited: NOW - 5 * H, traces: [T(1, 'error'), T(3, 'error'), T(9, 'finished')] }) && L.failedSince({ edited: NOW - 5 * H, traces: [T(1, 'error'), T(3, 'finished'), T(9, 'finished')] }) === null && L.failedSince({ edited: NOW - 5 * H, traces: [T(1, 'error'), T(9, 'error')] }) === null && L.failedSince({ edited: null, traces: [T(1, 'error')] }) === null);

// ---- told by several
check('runs told by several are one list: each once, with how long where someone knew', JSON.stringify(L.earlyRuns([{ t: 5000, secs: null }, { t: 90000, secs: 3 }], [{ t: 5400, secs: 7 }], [{ t: 60000, secs: null }])) === JSON.stringify([{ t: 5000, secs: 7 }, { t: 60000, secs: null }, { t: 90000, secs: 3 }]));
const f = at({ runs: daily(8, 4 * D) }), aside = (sig) => ({ 'stopped|automation.a': { level: 'meant', sig } });
check('meant: until it runs and stops again; the others until they are changed', !!L.earlyMeant(f, 'c1', aside(L.earlySig(f, 'c1'))) && !L.earlyMeant(Object.assign({}, f, { since: f.since + D }), 'c1', aside(L.earlySig(f, 'c1'))) && L.earlySig({ kind: 'blocked' }, 'c1') === 'c1');
