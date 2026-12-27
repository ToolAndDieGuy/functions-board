// What automations did, day by day (lib/activity.js): the integration's rows (days.py) added up for a function or the whole
// home, the days as bars, and whether there is a trend to speak of. (The rows themselves are tests/backend/test_days.py.)
const L = require('./lib/board-lib');
const { check } = require('./lib/check');

const A = 'automation.a', B = 'automation.b', TODAY = '2026-03-02';
const days = {
  [A]: { '2026-03-02': [4, 1, 12.5, 2, 0], '2026-03-01': [3, 0, 6, 0, 0], '2026-02-27': [1, 0, 1, 0, 1], '2026-01-01': [50, 9, 0, 0, 0] },
  [B]: { '2026-03-02': [1, 0, 0.5, 0, 0], '2026-02-28': [2, 2, 3, 5, 0], bad: [1, 0, 0, 0, 0], '2026-02-26': [1, 0, 0] },
};

check('activity: the days end with today, across the end of a month and a leap day', L.dayList(TODAY, 4).join() === '2026-02-27,2026-02-28,2026-03-01,2026-03-02' && L.dayList('2024-03-01', 2).join() === '2024-02-29,2024-03-01' && L.dayList('', 3).length === 0);
const a = L.activityOf(days, [A, B], TODAY, 4);
check('activity: several automations are added up day by day, and over the days', a.rows.map((r) => [r.day.slice(8), r.ran, r.failed, r.stopped].join(':')).join(' ') === '27:1:0:0 28:2:2:5 01:3:0:0 02:5:1:2' && a.ran === 11 && a.failed === 3 && a.stopped === 7 && a.secs === 23, a);
check('activity: likely more stops than counted is said when any day says so; a row that is damaged is left out', a.more === true && L.activityOf(days, [B], TODAY, 4).more === false && L.activityOf(days, [B], TODAY, 10).ran === 3);
check('activity: since when anything was kept, though it is before the days shown; nothing kept is said as that', a.since === '2026-01-01' && L.activityOf(days, ['automation.none'], TODAY, 4).since === null && L.activityOf(null, [A], TODAY, 4).ran === 0, a.since);
check('activity: only the automations asked for count', L.activityOf(days, [B], TODAY, 4).ran === 3 && L.activityOf(days, [], TODAY, 4).ran === 0);

const span = (list) => ({ rows: list.map((ran, i) => ({ day: L.dayList(TODAY, list.length)[i], ran, failed: 0, secs: 0, stopped: 0 })), since: '2025-01-01' });
check('activity: more in the later half is up, fewer is down, about the same is the same', L.activityTrend(span([1, 1, 1, 1, 4, 4, 4, 4])) === 'up' && L.activityTrend(span([4, 4, 4, 4, 1, 1, 1, 1])) === 'down' && L.activityTrend(span([3, 3, 3, 3, 3, 4, 3, 3])) === 'same');
check('activity: too few runs, or kept for less than the days shown, is no trend', L.activityTrend(span([0, 0, 1, 0, 2, 1, 1, 0])) === null && L.activityTrend(Object.assign(span([1, 1, 1, 1, 4, 4, 4, 4]), { since: '2026-03-01' })) === null && L.activityTrend(Object.assign(span([1, 1, 1, 1, 4, 4, 4, 4]), { since: null })) === null);

const bars = L.activityBars(a.rows, 40, 20);
check('activity: bars: the busiest day is full height, a day with one run still shows, a day with none is no bar', bars.length === 4 && bars[3].h === 20 && bars[3].y === 0 && bars[0].h === 4 && bars[0].y === 16 && L.activityBars(span([0, 5]).rows, 10, 10)[0].h === 0, bars);
check('activity: ... the part that failed is drawn within its bar, and they fill the width', bars[1].failed === bars[1].h && bars[3].failed === 4 && bars[2].failed === 0 && Math.abs(bars[3].x + bars[3].w - 40) < 0.5, bars);

// 0.39.0b7: how many of the days shown anything was counted on, which is what a count is a count of
check('0.39.0b7 activity: the days counted start with the first row of any automation of the home, within the days shown', L.activityCounted(days, TODAY, 14) === 14 && L.activityCounted({ [B]: days[B] }, TODAY, 14) === 3 && L.activityCounted({ [A]: { '2026-03-02': [1, 0, 0, 0, 0] }, x: {} }, TODAY, 14) === 1);
check('0.39.0b7 activity: a damaged row counts for no day, and nothing kept is no days', L.activityCounted({ [A]: { '2026-02-20': [1, 0] } }, TODAY, 14) === 0 && L.activityCounted({}, TODAY) === 0 && L.activityCounted(null, TODAY) === 0);
check('0.39.0b7 activity: a day needs the least asked for to be full height, and one with more still is', L.activityBars(span([1, 0]).rows, 10, 20, 1, 4)[0].h === 5 && L.activityBars(span([1, 8]).rows, 10, 20, 1, 4)[1].h === 20);
