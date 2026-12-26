// What was changed about a function, among what ran (0.39.0, lib/fnlog.js).
const L = require('./lib/board-lib');
const { check } = require('./lib/check');
const NOW = 1e12, S = 1000, H = 3600;
const rows = [{ id: 'a', at: 1e9 - 10 * H, kind: 'edited', items: ['automation.x'] }, { id: 'b', at: 1e9 - 8 * H, kind: 'checks', ok: [{ id: 'c', name: 'C' }], failed: [], unsure: [] },
  { id: 'c', at: 1e9 - 6 * H, kind: 'paused' }, { id: 'd', at: 1e9 - 4 * H, kind: 'version_made_active', version: 'V' }];
const es = L.logEntries({ now: 1e9, rows }, NOW - 7 * H * S, NOW);
check('the integration\'s rows are entries of History: edits and checks, in this browser\'s time', es.map((e) => e.kind).join() === 'edit,check,edit,edit' && es[0].t === NOW - 10 * H * S && es[0].id === 'log:a', es);
check('... a Home Assistant whose clock is a minute behind is read by its own clock', L.logEntries({ now: 1e9 - 60, rows: [{ id: 'a', at: 1e9 - 120, kind: 'edited' }] }, 0, NOW)[0].t === NOW - 60 * S);
check('... older than the reach is marked', es.map((e) => e.old).join() === 'true,true,false,false' && L.logEntries(null, 0, NOW).length === 0);
const run = (h, exec, more) => Object.assign({ id: 'run:' + h, kind: 'run', t: NOW - h * H * S, state: 'stopped', exec }, more);
const all = [...es, run(11, 'finished'), run(9, 'finished'), run(7, 'error'), run(5, 'failed_conditions'), run(4.5, 'finished', { nt: true }), run(3, 'finished'), run(0, null, { state: 'running' })];
const f = L.followed(all, es[0]);
check('what followed an edit: the runs until the next change, how they ended, and the first checks', f.runs === 2 && f.failed === 1 && f.stopped === 1 && f.check === es[1] && f.until === es[3].t, f);
check('... a pause isn\'t a change of what it does; the last change is followed until now, one still going not counted', !L.isChange(es[2]) && L.isChange(es[3]) && L.followed(all, es[3]).runs === 1 && L.followed(all, es[3]).until === null && L.followed(all, es[3]).check === null);
const p = (id, more) => Object.assign({ id, cfg: { alias: id } }, more);
const items = { 'automation.x': [p('1'), p('1')], 'automation.new': [null, p('2')], 'script.gone': [p('g'), null], 'automation.y': [p('3'), p('3', { yaml: true })], 'input_number.h': [p('h'), p('h')], 'script.big': null };
check('put back: what an editor of Home Assistant\'s keeps, there before and after: an automation, a script, a helper made in its pages', L.logCanBack(Object.assign({ 'sensor.t': [p('s'), p('s')] }, items)).join() === 'automation.x,input_number.h', L.logCanBack(items));
check('made again: what the change deleted, when it was kept whole and wasn\'t YAML\'s', L.logCanRemake(Object.assign({ 'script.yaml': [p('y', { yaml: true }), null] }, items)).join() === 'script.gone' && L.logIsHelper('input_number.h') && !L.logIsHelper('automation.x'), L.logCanRemake(items));
const [was, is] = L.logSides(items);
check('the two sides, for the difference in words', Object.keys(was.items).join() === 'automation.x,script.gone,automation.y,input_number.h' && Object.keys(is.items).join() === 'automation.x,automation.new,automation.y,input_number.h');
const tl = (e) => L.tlFromDebug ? L.tlFromDebug([e])[0] : null, e = es[1], bad = { ...e, row: { ...e.row, failed: [{ id: 'c' }] } };
check('in the timeline a failing check is an error, a passing one fine', !tl(e) || (tl(e).tone === 'ok' && tl(bad).tone === 'err'), [tl(e), tl(bad)]);

// ---- what followed a change, by the runs the integration keeps (0.39.0)
{
  const r = (t, how) => ({ t, secs: 1, how: how || 'finished' }), runsOf = new Map([['automation.a', [r(10), r(20), r(30, 'error'), r(40)]], ['automation.b', [r(25)]]]);
  const f = L.followedKept(runsOf, ['automation.a', 'automation.b', 'automation.c'], 15, null);
  check('what followed an edit is counted from the runs kept, every automation of the function, with how many failed', f.runs === 4 && f.failed === 1 && f.more === false, f);
  check('... only until the next change, and nothing kept of any of them is no answer', L.followedKept(runsOf, ['automation.a'], 15, 35).runs === 2 && L.followedKept(runsOf, ['automation.c'], 15, null) === null && L.followedKept(null, ['automation.a'], 15, null) === null);
  const busy = new Map([['automation.a', Array.from({ length: L.LEDGER_RUNS }, (_, i) => r(100 + i))]]);
  check('... one that has run more often since than is kept: at least that many, said so', L.followedKept(busy, ['automation.a'], 50, null).more === true && L.followedKept(busy, ['automation.a'], 150, null).more === false);
}
